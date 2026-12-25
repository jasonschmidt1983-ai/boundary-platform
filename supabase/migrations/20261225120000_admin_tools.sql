-- Boundary admin tools: error log, admin audit log, view-as, feature switches, first sign-in dates.
-- NOT applied to production. Apply only after a backup and Jason's explicit approval, BEFORE
-- deploying the matching edge functions or merging the app. See docs/ADMIN_TOOLS.md for rollback.
-- Retention, confirmed by Jason: errors 90 days, admin history 12 months. Old entries are deleted daily.
begin;

-- ---------------------------------------------------------------- shared helpers
create function boundary_private.require_admin(p_workspace uuid) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if (select auth.uid()) is null or public.boundary_role(p_workspace) is distinct from 'admin' then
  raise exception 'Only an administrator can do this.' using errcode='42501';
 end if;
 if (select auth.jwt()->>'aal') is distinct from 'aal2' then
  raise exception 'Administrator verification required.' using errcode='42501';
 end if;
end $$;

create function boundary_private.member_name(p_workspace uuid,p_user uuid) returns text
language sql stable security definer set search_path='' as $$
 select coalesce(nullif(btrim(display_name),''),'Team member') from public.memberships where workspace_id=p_workspace and user_id=p_user
$$;

-- ---------------------------------------------------------------- 1a. admin audit log
-- Names are copied in so the history still makes sense after someone is removed.
-- Emails, codes, messages and travel details have no column here.
create table public.admin_audit_log(
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 occurred_at timestamptz not null default now(),
 actor_id uuid not null,
 actor_name text not null check(char_length(actor_name)<=120),
 action text not null check(action in ('member_invited','member_restored','role_changed','member_removed','signin_code_created','switch_changed','view_as_started','view_as_ended')),
 target_id uuid,
 target_name text check(char_length(target_name)<=120),
 detail text check(char_length(detail)<=80),
 -- Edge functions write 'started' before acting, so an action can never go unrecorded.
 outcome text not null default 'done' check(outcome in ('started','done','failed'))
);
create index admin_audit_log_recent_idx on public.admin_audit_log(workspace_id,occurred_at desc,id desc);
alter table public.admin_audit_log enable row level security;
revoke all on public.admin_audit_log from public,anon,authenticated,service_role;
grant select on public.admin_audit_log to authenticated;
grant select,insert on public.admin_audit_log to service_role;
grant update(outcome,target_id) on public.admin_audit_log to service_role;
create policy admin_audit_admin_read on public.admin_audit_log for select to authenticated
 using (public.boundary_role(workspace_id)='admin' and (select auth.jwt()->>'aal')='aal2');

-- ---------------------------------------------------------------- 1b. client error log
create table public.client_errors(
 id bigint generated always as identity primary key,
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 occurred_at timestamptz not null default now(),
 user_id uuid not null references auth.users(id) on delete cascade,
 member_name text not null,
 message text not null check(char_length(message) between 1 and 200),
 page text not null check(page in ('overview','matches','match','gameday','whats-new','accessibility','calendar','squad','travel','access','updates','other')),
 app_version text not null check(app_version ~ '^[0-9A-Za-z.+-]{1,40}$'),
 resolved_at timestamptz,
 resolved_by uuid
);
create index client_errors_recent_idx on public.client_errors(workspace_id,occurred_at desc,id desc);
create index client_errors_user_idx on public.client_errors(user_id,occurred_at desc);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from public,anon,authenticated,service_role;
grant select on public.client_errors to authenticated;
create policy client_errors_admin_read on public.client_errors for select to authenticated
 using (public.boundary_role(workspace_id)='admin' and (select auth.jwt()->>'aal')='aal2');

-- Second scrub, in case an old or altered app sends too much. Mirrors src/errorLog.js.
create function boundary_private.scrub_error(p_message text) returns text
language plpgsql immutable set search_path='' as $$
declare v text:=left(coalesce(p_message,''),2000);
begin
 v:=regexp_replace(v,'[[:space:]]+',' ','g');
 v:=regexp_replace(v,'[a-z][a-z0-9+.-]*://[^ ]+','[link]','gi');
 v:=regexp_replace(v,'[^ @]+@[^ @]+','[email]','g');
 v:=regexp_replace(v,'"[^"]*("|$)|`[^`]*(`|$)|“[^”]*(”|$)|‘[^’]*(’|$)','[text]','g');
 v:=regexp_replace(v,'(^|[^[:alnum:]])''([^'']|''[[:alnum:]])*(''|$)','\1[text]','g');
 v:=regexp_replace(v,'=\([^)]*(\)|$)','=[text]','g');
 v:=regexp_replace(v,'[A-Za-z0-9_+/=.-]{20,}','[removed]','g');
 v:=regexp_replace(v,'[0-9][0-9 -]{2,}[0-9]','[number]','g');
 v:=btrim(left(v,200));
 return case when v='' then 'Unknown error' else v end;
end $$;

create function boundary_private.log_error(p_workspace uuid,p_message text,p_page text,p_version text) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid());
begin
 if uid is null or not public.boundary_is_member(p_workspace) then
  raise exception 'Sign-in required.' using errcode='42501';
 end if;
 -- A crash loop on one phone must not fill the log.
 if (select count(*) from public.client_errors where user_id=uid and occurred_at>now()-interval '1 hour')>=30 then return false;end if;
 insert into public.client_errors(workspace_id,user_id,member_name,message,page,app_version) values(
  p_workspace,uid,boundary_private.member_name(p_workspace,uid),boundary_private.scrub_error(p_message),
  case when p_page in ('overview','matches','match','gameday','whats-new','accessibility','calendar','squad','travel','access','updates') then p_page else 'other' end,
  case when p_version ~ '^[0-9A-Za-z.+-]{1,40}$' then p_version else 'unknown' end);
 return true;
end $$;

create function boundary_private.resolve_error(p_error bigint,p_resolved boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare ws uuid;
begin
 select workspace_id into ws from public.client_errors where id=p_error;
 perform boundary_private.require_admin(ws);
 update public.client_errors set resolved_at=case when p_resolved then now() end,resolved_by=case when p_resolved then (select auth.uid()) end where id=p_error;
 return true;
end $$;

-- ---------------------------------------------------------------- 3. feature switches
-- No row means the feature is on.
create table public.feature_switches(
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 feature text not null check(feature in ('push','scores','travel','announcements','availability')),
 enabled boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key(workspace_id,feature)
);
alter table public.feature_switches enable row level security;
revoke all on public.feature_switches from public,anon,authenticated,service_role;
grant select on public.feature_switches to authenticated,service_role;
create policy feature_switches_member_read on public.feature_switches for select to authenticated using (public.boundary_is_member(workspace_id));

-- Administrators keep access while a feature is off, so they can fix it before turning it back on.
create function boundary_private.feature_allowed(p_workspace uuid,p_feature text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.feature_switches where workspace_id=p_workspace and feature=p_feature),true)
  or coalesce(public.boundary_role(p_workspace)='admin',false)
$$;

create policy feature_travel on public.travel_itineraries as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'travel')) with check (boundary_private.feature_allowed(workspace_id,'travel'));
create policy feature_travel on public.travel_itinerary_items as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'travel')) with check (boundary_private.feature_allowed(workspace_id,'travel'));
create policy feature_travel on public.travel_itinerary_members as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'travel')) with check (boundary_private.feature_allowed(workspace_id,'travel'));
-- workspace_settings holds only the shared travel details.
create policy feature_travel on public.workspace_settings as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'travel')) with check (boundary_private.feature_allowed(workspace_id,'travel'));
create policy feature_announcements on public.announcements as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'announcements')) with check (boundary_private.feature_allowed(workspace_id,'announcements'));
create policy feature_announcements on public.announcement_reads as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'announcements')) with check (boundary_private.feature_allowed(workspace_id,'announcements'));
create policy feature_availability on public.availability as restrictive for all to authenticated using (boundary_private.feature_allowed(workspace_id,'availability')) with check (boundary_private.feature_allowed(workspace_id,'availability'));

-- Room plans are read by a definer function, which row policies do not reach. Put the check in front.
alter function boundary_private.read_room_plans(uuid) rename to read_room_plans_unswitched;
revoke all on function boundary_private.read_room_plans_unswitched(uuid) from public,anon,authenticated;
create function boundary_private.read_room_plans(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not boundary_private.feature_allowed(p_workspace,'travel') then
  return jsonb_build_object('editable',false,'full_access',false,'room_numbers',false,'stays','[]'::jsonb,'members','[]'::jsonb,'audit','[]'::jsonb);
 end if;
 return boundary_private.read_room_plans_unswitched(p_workspace);
end $$;

create function boundary_private.set_switch(p_workspace uuid,p_feature text,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); before boolean;
begin
 perform boundary_private.require_admin(p_workspace);
 if p_enabled is null then raise exception 'Choose on or off.';end if;
 insert into public.feature_switches(workspace_id,feature) values(p_workspace,p_feature) on conflict do nothing;
 select enabled into before from public.feature_switches where workspace_id=p_workspace and feature=p_feature for update;
 if before=p_enabled then return p_enabled;end if;
 update public.feature_switches set enabled=p_enabled,updated_at=now() where workspace_id=p_workspace and feature=p_feature;
 insert into public.admin_audit_log(workspace_id,actor_id,actor_name,action,detail)
 values(p_workspace,uid,left(boundary_private.member_name(p_workspace,uid),120),'switch_changed',p_feature||case when p_enabled then ' on' else ' off' end);
 return p_enabled;
end $$;

-- ---------------------------------------------------------------- 2. view-as, read-only
create table boundary_private.view_as_sessions(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 admin_id uuid not null,
 target_id uuid not null,
 target_name text not null,
 started_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '30 minutes',
 ended_at timestamptz
);
create index view_as_open_idx on boundary_private.view_as_sessions(workspace_id) where ended_at is null;
alter table boundary_private.view_as_sessions enable row level security;
revoke all on boundary_private.view_as_sessions from public,anon,authenticated,service_role;

create function boundary_private.close_view_as(p_session uuid,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare s boundary_private.view_as_sessions;
begin
 update boundary_private.view_as_sessions set ended_at=least(now(),expires_at) where id=p_session and ended_at is null returning * into s;
 if s.id is null then return;end if;
 insert into public.admin_audit_log(workspace_id,occurred_at,actor_id,actor_name,action,target_id,target_name,detail)
 values(s.workspace_id,s.ended_at,s.admin_id,left(coalesce(boundary_private.member_name(s.workspace_id,s.admin_id),'Former administrator'),120),'view_as_ended',s.target_id,s.target_name,p_reason);
end $$;

create function boundary_private.start_view_as(p_workspace uuid,p_member uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=(select auth.uid()); target_role text; s boundary_private.view_as_sessions;
begin
 perform boundary_private.require_admin(p_workspace);
 select role into target_role from public.memberships where workspace_id=p_workspace and user_id=p_member;
 if target_role is null then raise exception 'That person no longer has access.';end if;
 if target_role='admin' then raise exception 'View-as is not available for administrators.' using errcode='42501';end if;
 -- Close this administrator's earlier session, and record anyone's session that ran out of time.
 perform boundary_private.close_view_as(id,case when expires_at<=now() then 'Timed out' else 'Replaced by a new session' end)
  from boundary_private.view_as_sessions where workspace_id=p_workspace and ended_at is null and (admin_id=uid or expires_at<=now());
 insert into boundary_private.view_as_sessions(workspace_id,admin_id,target_id,target_name)
 values(p_workspace,uid,p_member,left(boundary_private.member_name(p_workspace,p_member),120)) returning * into s;
 insert into public.admin_audit_log(workspace_id,actor_id,actor_name,action,target_id,target_name,detail)
 values(p_workspace,uid,left(boundary_private.member_name(p_workspace,uid),120),'view_as_started',p_member,s.target_name,'Read-only, 30 minutes at most');
 return jsonb_build_object('session',s.id,'user_id',p_member,'name',s.target_name,'role',target_role,'expires_at',s.expires_at);
end $$;

create function boundary_private.end_view_as(p_session uuid) returns void
language plpgsql security definer set search_path='' as $$
declare s boundary_private.view_as_sessions;
begin
 select * into s from boundary_private.view_as_sessions where id=p_session and admin_id=(select auth.uid());
 if s.id is null then raise exception 'View-as session not found.' using errcode='42501';end if;
 perform boundary_private.close_view_as(p_session,case when s.expires_at<=now() then 'Timed out' else 'Exited' end);
end $$;

-- Who this live session may look at, or null once it has ended.
create function boundary_private.view_as_target(p_session uuid) returns boundary_private.view_as_sessions
language plpgsql security definer set search_path='' as $$
declare s boundary_private.view_as_sessions;
begin
 select * into s from boundary_private.view_as_sessions where id=p_session and admin_id=(select auth.uid());
 if s.id is null then raise exception 'View-as session not found.' using errcode='42501';end if;
 perform boundary_private.require_admin(s.workspace_id);
 if s.ended_at is not null then return null;end if;
 if s.expires_at<=now() then perform boundary_private.close_view_as(s.id,'Timed out');return null;end if;
 if not exists(select 1 from public.memberships where workspace_id=s.workspace_id and user_id=s.target_id and role<>'admin') then
  perform boundary_private.close_view_as(s.id,'Member access changed');return null;
 end if;
 return s;
end $$;

-- Reads as the member, through the real row policies. This function is SECURITY INVOKER on purpose:
-- it runs as the ordinary signed-in database role, checks the audited session, swaps the identity the
-- policies see for this transaction only, reads, then swaps back. It issues no token and makes no writes.
-- Contacts are not read at all, and administrators cannot be viewed.
create function public.boundary_view_as_data(p_session uuid) returns jsonb
language plpgsql volatile security invoker set search_path='' as $$
declare
 s boundary_private.view_as_sessions; ws uuid; result jsonb;
 old_claims text:=current_setting('request.jwt.claims',true);
 old_claim text:=current_setting('request.jwt.claim',true);
 old_sub text:=current_setting('request.jwt.claim.sub',true);
begin
 if current_user<>'authenticated' then raise exception 'Not available.' using errcode='42501';end if;
 s:=boundary_private.view_as_target(p_session);
 if s.id is null then return jsonb_build_object('ended',true);end if;
 ws:=s.workspace_id;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',s.target_id,'role','authenticated','aal','aal1')::text,true),
  set_config('request.jwt.claim','',true),set_config('request.jwt.claim.sub',s.target_id::text,true);
 if (select auth.uid()) is distinct from s.target_id then raise exception 'View-as could not be prepared.';end if;
 result:=jsonb_build_object('ended',false,'expires_at',s.expires_at,
  'memberships',(select coalesce(jsonb_agg(jsonb_build_object('user_id',x.user_id,'workspace_id',x.workspace_id,'role',x.role,'display_name',x.display_name)),'[]') from public.memberships x where x.workspace_id=ws and x.user_id=s.target_id),
  'events',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.events x where x.workspace_id=ws),
  'announcements',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.announcements x where x.workspace_id=ws),
  'announcement_reads',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.announcement_reads x where x.workspace_id=ws),
  'squad_members',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.squad_members x where x.workspace_id=ws),
  'run_sheet_items',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.run_sheet_items x where x.workspace_id=ws),
  'workspace_settings',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.workspace_settings x where x.workspace_id=ws),
  'match_selections',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.match_selections x where x.workspace_id=ws),
  'tournament_fixtures',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.tournament_fixtures x where x.workspace_id=ws),
  'availability',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.availability x where x.workspace_id=ws),
  'boundary_competitions',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.boundary_competitions x where x.workspace_id=ws),
  'travel_itineraries',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.travel_itineraries x where x.workspace_id=ws),
  'travel_itinerary_items',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.travel_itinerary_items x where x.workspace_id=ws),
  'travel_itinerary_members',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.travel_itinerary_members x where x.workspace_id=ws),
  'accessibility_feedback',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.accessibility_feedback x where x.workspace_id=ws),
  'feature_switches',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.feature_switches x where x.workspace_id=ws),
  'boundary_room_plans',public.boundary_room_plans(ws));
 perform set_config('request.jwt.claims',coalesce(old_claims,''),true),
  set_config('request.jwt.claim',coalesce(old_claim,''),true),set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
 return result;
end $$;

-- ---------------------------------------------------------------- public entry points
create function public.boundary_log_error(p_workspace uuid,p_message text,p_page text,p_version text) returns boolean
language sql security invoker set search_path='' as $$select boundary_private.log_error(p_workspace,p_message,p_page,p_version)$$;
create function public.boundary_resolve_error(p_error bigint,p_resolved boolean) returns boolean
language sql security invoker set search_path='' as $$select boundary_private.resolve_error(p_error,p_resolved)$$;
create function public.boundary_set_switch(p_workspace uuid,p_feature text,p_enabled boolean) returns boolean
language sql security invoker set search_path='' as $$select boundary_private.set_switch(p_workspace,p_feature,p_enabled)$$;
create function public.boundary_view_as_start(p_workspace uuid,p_member uuid) returns jsonb
language sql security invoker set search_path='' as $$select boundary_private.start_view_as(p_workspace,p_member)$$;
create function public.boundary_view_as_end(p_session uuid) returns void
language sql security invoker set search_path='' as $$select boundary_private.end_view_as(p_session)$$;

revoke all on function
 boundary_private.require_admin(uuid),boundary_private.member_name(uuid,uuid),boundary_private.scrub_error(text),
 boundary_private.log_error(uuid,text,text,text),boundary_private.resolve_error(bigint,boolean),
 boundary_private.feature_allowed(uuid,text),boundary_private.read_room_plans(uuid),boundary_private.set_switch(uuid,text,boolean),
 boundary_private.close_view_as(uuid,text),boundary_private.start_view_as(uuid,uuid),boundary_private.end_view_as(uuid),boundary_private.view_as_target(uuid),
 public.boundary_log_error(uuid,text,text,text),public.boundary_resolve_error(bigint,boolean),public.boundary_set_switch(uuid,text,boolean),
 public.boundary_view_as_start(uuid,uuid),public.boundary_view_as_end(uuid),public.boundary_view_as_data(uuid)
 from public,anon,authenticated;
grant execute on function
 boundary_private.log_error(uuid,text,text,text),boundary_private.resolve_error(bigint,boolean),
 boundary_private.feature_allowed(uuid,text),boundary_private.read_room_plans(uuid),boundary_private.set_switch(uuid,text,boolean),
 boundary_private.start_view_as(uuid,uuid),boundary_private.end_view_as(uuid),boundary_private.view_as_target(uuid),
 public.boundary_log_error(uuid,text,text,text),public.boundary_resolve_error(bigint,boolean),public.boundary_set_switch(uuid,text,boolean),
 public.boundary_view_as_start(uuid,uuid),public.boundary_view_as_end(uuid),public.boundary_view_as_data(uuid)
 to authenticated;

-- ---------------------------------------------------------------- retention
create function boundary_private.delete_old_logs() returns void
language sql security definer set search_path='' as $$
 delete from public.client_errors where occurred_at<now()-interval '90 days';
 delete from public.admin_audit_log where occurred_at<now()-interval '12 months';
 delete from boundary_private.view_as_sessions where started_at<now()-interval '12 months';
$$;
revoke all on function boundary_private.delete_old_logs() from public,anon,authenticated,service_role;
-- Production already uses pg_cron for availability reminders. 16:20 UTC is early morning in Canberra.
do $$begin
 if exists(select 1 from pg_catalog.pg_extension where extname='pg_cron') then
  perform cron.schedule('delete-old-admin-logs','20 16 * * *','select boundary_private.delete_old_logs()');
 else raise notice 'pg_cron is not installed, so old log entries will not be deleted automatically.';
 end if;
end$$;

-- ---------------------------------------------------------------- 4. first sign-in dates
-- People already using Boundary at rollout were all stamped in one go, so their date is "on or before".
alter table public.first_sign_in_notifications add column estimated boolean not null default false;
update public.first_sign_in_notifications f set estimated=true
where exists(select 1 from public.first_sign_in_notifications o where o.first_signed_in_at=f.first_signed_in_at and o.id<>f.id);

commit;
