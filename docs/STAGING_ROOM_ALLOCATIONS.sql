-- STAGING ONLY. Requires prior travel security drafts. Separate private data store.
begin;
create table boundary_private.room_stays(
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 label text not null check(char_length(btrim(label)) between 1 and 120),
 check_in date not null,check_out date not null,
 review_on date,
 published boolean not null default false,
 revision integer not null default 1,
 unique(id,workspace_id),
 check(check_out>check_in),check(review_on is null or review_on>=check_out)
);
create table boundary_private.rooms(
 id uuid primary key default gen_random_uuid(),
 stay_id uuid not null references boundary_private.room_stays(id) on delete cascade,
 label text not null check(char_length(btrim(label)) between 1 and 80),
 hotel_room_number text check(hotel_room_number is null or hotel_room_number ~ '^[A-Za-z0-9][A-Za-z0-9 -]{0,15}
 capacity int not null check(capacity between 1 and 20),
 sort_order int not null,
 unique(id,stay_id)
);
create unique index hotel_room_number_per_stay on boundary_private.rooms(stay_id,lower(hotel_room_number)) where hotel_room_number is not null;
create table boundary_private.room_occupants(
 stay_id uuid not null,workspace_id uuid not null,room_id uuid not null,user_id uuid not null,
 primary key(stay_id,user_id),
 foreign key(stay_id,workspace_id) references boundary_private.room_stays(id,workspace_id) on delete cascade,
 foreign key(room_id,stay_id) references boundary_private.rooms(id,stay_id) on delete cascade,
 foreign key(user_id,workspace_id) references public.memberships(user_id,workspace_id) on delete cascade
);
create index room_occupants_user_idx on boundary_private.room_occupants(user_id,workspace_id);
create index room_occupants_room_idx on boundary_private.room_occupants(room_id);
create index room_stays_workspace_idx on boundary_private.room_stays(workspace_id,check_in);
create table boundary_private.room_audit(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id) on delete cascade,
 stay_id uuid not null,actor_id uuid,occurred_at timestamptz not null default clock_timestamp(),
 action text not null check(action in ('created','updated','removed','member_removed')),
 published boolean
);
create index room_audit_workspace_idx on boundary_private.room_audit(workspace_id,occurred_at desc);
alter table boundary_private.room_stays enable row level security;
alter table boundary_private.rooms enable row level security;
alter table boundary_private.room_occupants enable row level security;
alter table boundary_private.room_audit enable row level security;
revoke all on boundary_private.room_stays,boundary_private.rooms,boundary_private.room_occupants,boundary_private.room_audit from public,anon,authenticated;

-- Private definer functions are intentionally the only data access path.
-- They check current DB membership and MFA before reading or writing.
create function boundary_private.read_room_plans(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); r text; full_access boolean; admin_access boolean;
 result jsonb;
begin
 if uid is null then raise exception 'Sign-in required';end if;
 r:=public.boundary_role(p_workspace);
 if r is null then return jsonb_build_object('editable',false,'full_access',false,'room_numbers',false,'stays','[]'::jsonb,'members','[]'::jsonb,'audit','[]'::jsonb);end if;
 admin_access:=r='admin';
 if admin_access and (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 full_access:=r in ('admin','manager','coach');
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'label',s.label,'check_in',s.check_in,'check_out',s.check_out,
  'published',s.published,
  'revision',case when admin_access then s.revision else null end,
  'review_on',case when admin_access then s.review_on else null end,
  'rooms',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',rm.id,'label',rm.label,'capacity',rm.capacity,
    'occupants',(select coalesce(jsonb_agg(jsonb_build_object(
      'name',coalesce(nullif(btrim(m.display_name),''),'Team member'),
      'user_id',case when admin_access then o.user_id else null end,
      'is_self',o.user_id=uid
    ) order by m.display_name,o.user_id),'[]'::jsonb)
     from boundary_private.room_occupants o join public.memberships m on m.user_id=o.user_id and m.workspace_id=o.workspace_id where o.room_id=rm.id)
   ) || case when r in ('admin','manager') or (s.published and exists(select 1 from boundary_private.room_occupants mine_number where mine_number.room_id=rm.id and mine_number.user_id=uid)) then jsonb_build_object('hotel_room_number',rm.hotel_room_number) else '{}'::jsonb end order by rm.sort_order,rm.id),'[]'::jsonb)
   from boundary_private.rooms rm where rm.stay_id=s.id and
    (full_access or exists(select 1 from boundary_private.room_occupants mine where mine.room_id=rm.id and mine.user_id=uid)))
 ) order by s.check_in,s.label,s.id),'[]'::jsonb) into result
 from boundary_private.room_stays s where s.workspace_id=p_workspace and
 (full_access or (s.published and exists(select 1 from boundary_private.room_occupants mine where mine.stay_id=s.id and mine.user_id=uid)));
 return jsonb_build_object('editable',admin_access,'full_access',full_access,'room_numbers',r in ('admin','manager'),'stays',result,
  'members',case when admin_access then (select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.display_name),''),'Team member')) order by m.display_name,m.user_id),'[]'::jsonb) from public.memberships m where m.workspace_id=p_workspace) else '[]'::jsonb end,
  'audit',case when admin_access then (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc),'[]'::jsonb) from (select stay_id,actor_id,occurred_at,action,published from boundary_private.room_audit where workspace_id=p_workspace order by occurred_at desc limit 30) a) else '[]'::jsonb end);
end $$;

create function boundary_private.write_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); target uuid; old_revision int;
 in_date date; out_date date; review_date date; plan_label text; is_published boolean;
 room jsonb; member jsonb; room_label text; hotel_number text; room_capacity int; room_id uuid;
 occupant uuid; chosen uuid[]:=array[]::uuid[]; labels text[]:=array[]::text[]; numbers text[]:=array[]::text[];
 idx int:=0; action_name text;
begin
 if uid is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 -- Serialize plan writes across a workspace; prevents conflicting stays and overbooking.
 perform 1 from public.workspaces where id=p_workspace for update;
 if not found then raise exception 'Workspace unavailable';end if;
 if p_stay is not null then
  select revision into old_revision from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace for update;
  if not found or p_revision is null or old_revision<>p_revision then raise exception 'Allocation changed. Refresh and retry.';end if;
 elsif p_revision is not null then raise exception 'Invalid new allocation';end if;
 if p_plan is null then
  if p_stay is null then raise exception 'Choose an accommodation stay';end if;
  delete from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace;
  insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action) values(p_workspace,p_stay,uid,'removed');
  return p_stay;
 end if;
 if jsonb_typeof(p_plan) is distinct from 'object' or jsonb_typeof(p_plan->'rooms') is distinct from 'array' or jsonb_typeof(p_plan->'published') is distinct from 'boolean' then raise exception 'Invalid accommodation plan';end if;
 plan_label:=btrim(p_plan->>'label');in_date:=(p_plan->>'check_in')::date;out_date:=(p_plan->>'check_out')::date;
 review_date:=nullif(p_plan->>'review_on','')::date;is_published:=(p_plan->>'published')::boolean;
 if plan_label is null or char_length(plan_label) not between 1 and 120 or in_date is null or out_date is null or out_date<=in_date or (review_date is not null and review_date<out_date) or jsonb_array_length(p_plan->'rooms')>100 or (is_published and jsonb_array_length(p_plan->'rooms')=0) then raise exception 'Invalid stay dates, label or rooms';end if;
 -- Validate the entire plan before changing any record.
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  if jsonb_typeof(room) is distinct from 'object' or jsonb_typeof(room->'occupants') is distinct from 'array' or jsonb_typeof(room->'capacity') is distinct from 'number' then raise exception 'Invalid room';end if;
  room_label:=btrim(room->>'label');room_capacity:=(room->>'capacity')::int;
  if room_label is null or char_length(room_label) not between 1 and 80 or lower(room_label)=any(labels) or room_capacity not between 1 and 20 or jsonb_array_length(room->'occupants')>room_capacity then raise exception 'Invalid room label or capacity';end if;
  labels:=array_append(labels,lower(room_label));
  if room ? 'hotel_room_number' and jsonb_typeof(room->'hotel_room_number') not in ('string','null') then raise exception 'Invalid hotel room number';end if;
  hotel_number:=nullif(btrim(room->>'hotel_room_number'),'');
  if hotel_number is not null then
   if hotel_number !~ '^[A-Za-z0-9][A-Za-z0-9 -]{0,15}
  for member in select value from jsonb_array_elements(room->'occupants') loop
   if jsonb_typeof(member) is distinct from 'string' then raise exception 'Invalid occupant';end if;
   occupant:=(member#>>'{}')::uuid;
   if occupant=any(chosen) then raise exception 'A person can only occupy one room per stay';end if;
   if not exists(select 1 from public.memberships m where m.user_id=occupant and m.workspace_id=p_workspace) then raise exception 'Choose current workspace members';end if;
   if exists(select 1 from boundary_private.room_occupants o join boundary_private.room_stays s on s.id=o.stay_id where o.user_id=occupant and s.workspace_id=p_workspace and s.id is distinct from p_stay and s.check_in<out_date and in_date<s.check_out) then raise exception 'A person already has an overlapping accommodation stay';end if;
   chosen:=array_append(chosen,occupant);
  end loop;
 end loop;
 if p_stay is null then
  insert into boundary_private.room_stays(workspace_id,label,check_in,check_out,review_on,published)
  values(p_workspace,plan_label,in_date,out_date,review_date,is_published) returning id into target;
  action_name:='created';
 else
  target:=p_stay;
  update boundary_private.room_stays set label=plan_label,check_in=in_date,check_out=out_date,review_on=review_date,published=is_published,revision=revision+1 where id=target and workspace_id=p_workspace;
  delete from boundary_private.rooms where stay_id=target;
  action_name:='updated';
 end if;
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  idx:=idx+1;
  insert into boundary_private.rooms(stay_id,label,hotel_room_number,capacity,sort_order) values(target,btrim(room->>'label'),nullif(btrim(room->>'hotel_room_number'),''),(room->>'capacity')::int,idx) returning id into room_id;
  insert into boundary_private.room_occupants(stay_id,workspace_id,room_id,user_id)
  select target,p_workspace,room_id,(v#>>'{}')::uuid from jsonb_array_elements(room->'occupants') v;
 end loop;
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action,published) values(p_workspace,target,uid,action_name,is_published);
 return target;
end $$;

-- Log membership removals without retaining names or room contents. FK clears assignments.
create function boundary_private.audit_room_membership_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action)
 select old.workspace_id,o.stay_id,auth.uid(),'member_removed' from boundary_private.room_occupants o
 where o.workspace_id=old.workspace_id and o.user_id=old.user_id and exists(select 1 from public.workspaces w where w.id=old.workspace_id);
 return old;
end $$;
create trigger room_membership_removal before delete on public.memberships for each row execute function boundary_private.audit_room_membership_removal();
revoke all on function boundary_private.audit_room_membership_removal() from public,anon,authenticated;

-- Public invoker wrappers. Private schema is not in the REST exposed schemas.
-- No client table grants. The two internal functions independently enforce permissions.
grant usage on schema boundary_private to authenticated;
revoke all on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) to authenticated;
create function public.boundary_room_plans(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select boundary_private.read_room_plans(p_workspace)$$;
create function public.boundary_save_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language sql security invoker set search_path='' as $$select boundary_private.write_room_plan(p_workspace,p_stay,p_revision,p_plan)$$;
revoke all on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) to authenticated;
commit;
),
 capacity int not null check(capacity between 1 and 20),
 sort_order int not null,
 unique(id,stay_id)
);
create table boundary_private.room_occupants(
 stay_id uuid not null,workspace_id uuid not null,room_id uuid not null,user_id uuid not null,
 primary key(stay_id,user_id),
 foreign key(stay_id,workspace_id) references boundary_private.room_stays(id,workspace_id) on delete cascade,
 foreign key(room_id,stay_id) references boundary_private.rooms(id,stay_id) on delete cascade,
 foreign key(user_id,workspace_id) references public.memberships(user_id,workspace_id) on delete cascade
);
create index room_occupants_user_idx on boundary_private.room_occupants(user_id,workspace_id);
create index room_occupants_room_idx on boundary_private.room_occupants(room_id);
create index room_stays_workspace_idx on boundary_private.room_stays(workspace_id,check_in);
create table boundary_private.room_audit(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id) on delete cascade,
 stay_id uuid not null,actor_id uuid,occurred_at timestamptz not null default clock_timestamp(),
 action text not null check(action in ('created','updated','removed','member_removed')),
 published boolean
);
create index room_audit_workspace_idx on boundary_private.room_audit(workspace_id,occurred_at desc);
alter table boundary_private.room_stays enable row level security;
alter table boundary_private.rooms enable row level security;
alter table boundary_private.room_occupants enable row level security;
alter table boundary_private.room_audit enable row level security;
revoke all on boundary_private.room_stays,boundary_private.rooms,boundary_private.room_occupants,boundary_private.room_audit from public,anon,authenticated;

-- Private definer functions are intentionally the only data access path.
-- They check current DB membership and MFA before reading or writing.
create function boundary_private.read_room_plans(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); r text; full_access boolean; admin_access boolean;
 result jsonb;
begin
 if uid is null then raise exception 'Sign-in required';end if;
 r:=public.boundary_role(p_workspace);
 if r is null then return jsonb_build_object('editable',false,'full_access',false,'stays','[]'::jsonb,'members','[]'::jsonb,'audit','[]'::jsonb);end if;
 admin_access:=r='admin';
 if admin_access and (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 full_access:=r in ('admin','manager','coach');
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'label',s.label,'check_in',s.check_in,'check_out',s.check_out,
  'published',s.published,
  'revision',case when admin_access then s.revision else null end,
  'review_on',case when admin_access then s.review_on else null end,
  'rooms',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',rm.id,'label',rm.label,'capacity',rm.capacity,
    'occupants',(select coalesce(jsonb_agg(jsonb_build_object(
      'name',coalesce(nullif(btrim(m.display_name),''),'Team member'),
      'user_id',case when admin_access then o.user_id else null end,
      'is_self',o.user_id=uid
    ) order by m.display_name,o.user_id),'[]'::jsonb)
     from boundary_private.room_occupants o join public.memberships m on m.user_id=o.user_id and m.workspace_id=o.workspace_id where o.room_id=rm.id)
   ) order by rm.sort_order,rm.id),'[]'::jsonb)
   from boundary_private.rooms rm where rm.stay_id=s.id and
    (full_access or exists(select 1 from boundary_private.room_occupants mine where mine.room_id=rm.id and mine.user_id=uid)))
 ) order by s.check_in,s.label,s.id),'[]'::jsonb) into result
 from boundary_private.room_stays s where s.workspace_id=p_workspace and
 (full_access or (s.published and exists(select 1 from boundary_private.room_occupants mine where mine.stay_id=s.id and mine.user_id=uid)));
 return jsonb_build_object('editable',admin_access,'full_access',full_access,'stays',result,
  'members',case when admin_access then (select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.display_name),''),'Team member')) order by m.display_name,m.user_id),'[]'::jsonb) from public.memberships m where m.workspace_id=p_workspace) else '[]'::jsonb end,
  'audit',case when admin_access then (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc),'[]'::jsonb) from (select stay_id,actor_id,occurred_at,action,published from boundary_private.room_audit where workspace_id=p_workspace order by occurred_at desc limit 30) a) else '[]'::jsonb end);
end $$;

create function boundary_private.write_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); target uuid; old_revision int;
 in_date date; out_date date; review_date date; plan_label text; is_published boolean;
 room jsonb; member jsonb; room_label text; room_capacity int; room_id uuid;
 occupant uuid; chosen uuid[]:=array[]::uuid[]; labels text[]:=array[]::text[];
 idx int:=0; action_name text;
begin
 if uid is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 -- Serialize plan writes across a workspace; prevents conflicting stays and overbooking.
 perform 1 from public.workspaces where id=p_workspace for update;
 if not found then raise exception 'Workspace unavailable';end if;
 if p_stay is not null then
  select revision into old_revision from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace for update;
  if not found or p_revision is null or old_revision<>p_revision then raise exception 'Allocation changed. Refresh and retry.';end if;
 elsif p_revision is not null then raise exception 'Invalid new allocation';end if;
 if p_plan is null then
  if p_stay is null then raise exception 'Choose an accommodation stay';end if;
  delete from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace;
  insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action) values(p_workspace,p_stay,uid,'removed');
  return p_stay;
 end if;
 if jsonb_typeof(p_plan) is distinct from 'object' or jsonb_typeof(p_plan->'rooms') is distinct from 'array' or jsonb_typeof(p_plan->'published') is distinct from 'boolean' then raise exception 'Invalid accommodation plan';end if;
 plan_label:=btrim(p_plan->>'label');in_date:=(p_plan->>'check_in')::date;out_date:=(p_plan->>'check_out')::date;
 review_date:=nullif(p_plan->>'review_on','')::date;is_published:=(p_plan->>'published')::boolean;
 if plan_label is null or char_length(plan_label) not between 1 and 120 or in_date is null or out_date is null or out_date<=in_date or (review_date is not null and review_date<out_date) or jsonb_array_length(p_plan->'rooms')>100 or (is_published and jsonb_array_length(p_plan->'rooms')=0) then raise exception 'Invalid stay dates, label or rooms';end if;
 -- Validate the entire plan before changing any record.
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  if jsonb_typeof(room) is distinct from 'object' or jsonb_typeof(room->'occupants') is distinct from 'array' or jsonb_typeof(room->'capacity') is distinct from 'number' then raise exception 'Invalid room';end if;
  room_label:=btrim(room->>'label');room_capacity:=(room->>'capacity')::int;
  if room_label is null or char_length(room_label) not between 1 and 80 or lower(room_label)=any(labels) or room_capacity not between 1 and 20 or jsonb_array_length(room->'occupants')>room_capacity then raise exception 'Invalid room label or capacity';end if;
  labels:=array_append(labels,lower(room_label));
  for member in select value from jsonb_array_elements(room->'occupants') loop
   if jsonb_typeof(member) is distinct from 'string' then raise exception 'Invalid occupant';end if;
   occupant:=(member#>>'{}')::uuid;
   if occupant=any(chosen) then raise exception 'A person can only occupy one room per stay';end if;
   if not exists(select 1 from public.memberships m where m.user_id=occupant and m.workspace_id=p_workspace) then raise exception 'Choose current workspace members';end if;
   if exists(select 1 from boundary_private.room_occupants o join boundary_private.room_stays s on s.id=o.stay_id where o.user_id=occupant and s.workspace_id=p_workspace and s.id is distinct from p_stay and s.check_in<out_date and in_date<s.check_out) then raise exception 'A person already has an overlapping accommodation stay';end if;
   chosen:=array_append(chosen,occupant);
  end loop;
 end loop;
 if p_stay is null then
  insert into boundary_private.room_stays(workspace_id,label,check_in,check_out,review_on,published)
  values(p_workspace,plan_label,in_date,out_date,review_date,is_published) returning id into target;
  action_name:='created';
 else
  target:=p_stay;
  update boundary_private.room_stays set label=plan_label,check_in=in_date,check_out=out_date,review_on=review_date,published=is_published,revision=revision+1 where id=target and workspace_id=p_workspace;
  delete from boundary_private.rooms where stay_id=target;
  action_name:='updated';
 end if;
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  idx:=idx+1;
  insert into boundary_private.rooms(stay_id,label,capacity,sort_order) values(target,btrim(room->>'label'),(room->>'capacity')::int,idx) returning id into room_id;
  insert into boundary_private.room_occupants(stay_id,workspace_id,room_id,user_id)
  select target,p_workspace,room_id,(v#>>'{}')::uuid from jsonb_array_elements(room->'occupants') v;
 end loop;
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action,published) values(p_workspace,target,uid,action_name,is_published);
 return target;
end $$;

-- Log membership removals without retaining names or room contents. FK clears assignments.
create function boundary_private.audit_room_membership_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action)
 select old.workspace_id,o.stay_id,auth.uid(),'member_removed' from boundary_private.room_occupants o
 where o.workspace_id=old.workspace_id and o.user_id=old.user_id and exists(select 1 from public.workspaces w where w.id=old.workspace_id);
 return old;
end $$;
create trigger room_membership_removal before delete on public.memberships for each row execute function boundary_private.audit_room_membership_removal();
revoke all on function boundary_private.audit_room_membership_removal() from public,anon,authenticated;

-- Public invoker wrappers. Private schema is not in the REST exposed schemas.
-- No client table grants. The two internal functions independently enforce permissions.
grant usage on schema boundary_private to authenticated;
revoke all on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) to authenticated;
create function public.boundary_room_plans(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select boundary_private.read_room_plans(p_workspace)$$;
create function public.boundary_save_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language sql security invoker set search_path='' as $$select boundary_private.write_room_plan(p_workspace,p_stay,p_revision,p_plan)$$;
revoke all on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) to authenticated;
commit;
 or lower(hotel_number)=any(numbers) then raise exception 'Invalid or duplicate hotel room number';end if;
   numbers:=array_append(numbers,lower(hotel_number));
  end if;
  for member in select value from jsonb_array_elements(room->'occupants') loop
   if jsonb_typeof(member) is distinct from 'string' then raise exception 'Invalid occupant';end if;
   occupant:=(member#>>'{}')::uuid;
   if occupant=any(chosen) then raise exception 'A person can only occupy one room per stay';end if;
   if not exists(select 1 from public.memberships m where m.user_id=occupant and m.workspace_id=p_workspace) then raise exception 'Choose current workspace members';end if;
   if exists(select 1 from boundary_private.room_occupants o join boundary_private.room_stays s on s.id=o.stay_id where o.user_id=occupant and s.workspace_id=p_workspace and s.id is distinct from p_stay and s.check_in<out_date and in_date<s.check_out) then raise exception 'A person already has an overlapping accommodation stay';end if;
   chosen:=array_append(chosen,occupant);
  end loop;
 end loop;
 if p_stay is null then
  insert into boundary_private.room_stays(workspace_id,label,check_in,check_out,review_on,published)
  values(p_workspace,plan_label,in_date,out_date,review_date,is_published) returning id into target;
  action_name:='created';
 else
  target:=p_stay;
  update boundary_private.room_stays set label=plan_label,check_in=in_date,check_out=out_date,review_on=review_date,published=is_published,revision=revision+1 where id=target and workspace_id=p_workspace;
  delete from boundary_private.rooms where stay_id=target;
  action_name:='updated';
 end if;
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  idx:=idx+1;
  insert into boundary_private.rooms(stay_id,label,capacity,sort_order) values(target,btrim(room->>'label'),(room->>'capacity')::int,idx) returning id into room_id;
  insert into boundary_private.room_occupants(stay_id,workspace_id,room_id,user_id)
  select target,p_workspace,room_id,(v#>>'{}')::uuid from jsonb_array_elements(room->'occupants') v;
 end loop;
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action,published) values(p_workspace,target,uid,action_name,is_published);
 return target;
end $$;

-- Log membership removals without retaining names or room contents. FK clears assignments.
create function boundary_private.audit_room_membership_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action)
 select old.workspace_id,o.stay_id,auth.uid(),'member_removed' from boundary_private.room_occupants o
 where o.workspace_id=old.workspace_id and o.user_id=old.user_id and exists(select 1 from public.workspaces w where w.id=old.workspace_id);
 return old;
end $$;
create trigger room_membership_removal before delete on public.memberships for each row execute function boundary_private.audit_room_membership_removal();
revoke all on function boundary_private.audit_room_membership_removal() from public,anon,authenticated;

-- Public invoker wrappers. Private schema is not in the REST exposed schemas.
-- No client table grants. The two internal functions independently enforce permissions.
grant usage on schema boundary_private to authenticated;
revoke all on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) to authenticated;
create function public.boundary_room_plans(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select boundary_private.read_room_plans(p_workspace)$$;
create function public.boundary_save_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language sql security invoker set search_path='' as $$select boundary_private.write_room_plan(p_workspace,p_stay,p_revision,p_plan)$$;
revoke all on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) to authenticated;
commit;
),
 capacity int not null check(capacity between 1 and 20),
 sort_order int not null,
 unique(id,stay_id)
);
create table boundary_private.room_occupants(
 stay_id uuid not null,workspace_id uuid not null,room_id uuid not null,user_id uuid not null,
 primary key(stay_id,user_id),
 foreign key(stay_id,workspace_id) references boundary_private.room_stays(id,workspace_id) on delete cascade,
 foreign key(room_id,stay_id) references boundary_private.rooms(id,stay_id) on delete cascade,
 foreign key(user_id,workspace_id) references public.memberships(user_id,workspace_id) on delete cascade
);
create index room_occupants_user_idx on boundary_private.room_occupants(user_id,workspace_id);
create index room_occupants_room_idx on boundary_private.room_occupants(room_id);
create index room_stays_workspace_idx on boundary_private.room_stays(workspace_id,check_in);
create table boundary_private.room_audit(
 id uuid primary key default gen_random_uuid(),workspace_id uuid not null references public.workspaces(id) on delete cascade,
 stay_id uuid not null,actor_id uuid,occurred_at timestamptz not null default clock_timestamp(),
 action text not null check(action in ('created','updated','removed','member_removed')),
 published boolean
);
create index room_audit_workspace_idx on boundary_private.room_audit(workspace_id,occurred_at desc);
alter table boundary_private.room_stays enable row level security;
alter table boundary_private.rooms enable row level security;
alter table boundary_private.room_occupants enable row level security;
alter table boundary_private.room_audit enable row level security;
revoke all on boundary_private.room_stays,boundary_private.rooms,boundary_private.room_occupants,boundary_private.room_audit from public,anon,authenticated;

-- Private definer functions are intentionally the only data access path.
-- They check current DB membership and MFA before reading or writing.
create function boundary_private.read_room_plans(p_workspace uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); r text; full_access boolean; admin_access boolean;
 result jsonb;
begin
 if uid is null then raise exception 'Sign-in required';end if;
 r:=public.boundary_role(p_workspace);
 if r is null then return jsonb_build_object('editable',false,'full_access',false,'stays','[]'::jsonb,'members','[]'::jsonb,'audit','[]'::jsonb);end if;
 admin_access:=r='admin';
 if admin_access and (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 full_access:=r in ('admin','manager','coach');
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',s.id,'label',s.label,'check_in',s.check_in,'check_out',s.check_out,
  'published',s.published,
  'revision',case when admin_access then s.revision else null end,
  'review_on',case when admin_access then s.review_on else null end,
  'rooms',(select coalesce(jsonb_agg(jsonb_build_object(
    'id',rm.id,'label',rm.label,'capacity',rm.capacity,
    'occupants',(select coalesce(jsonb_agg(jsonb_build_object(
      'name',coalesce(nullif(btrim(m.display_name),''),'Team member'),
      'user_id',case when admin_access then o.user_id else null end,
      'is_self',o.user_id=uid
    ) order by m.display_name,o.user_id),'[]'::jsonb)
     from boundary_private.room_occupants o join public.memberships m on m.user_id=o.user_id and m.workspace_id=o.workspace_id where o.room_id=rm.id)
   ) order by rm.sort_order,rm.id),'[]'::jsonb)
   from boundary_private.rooms rm where rm.stay_id=s.id and
    (full_access or exists(select 1 from boundary_private.room_occupants mine where mine.room_id=rm.id and mine.user_id=uid)))
 ) order by s.check_in,s.label,s.id),'[]'::jsonb) into result
 from boundary_private.room_stays s where s.workspace_id=p_workspace and
 (full_access or (s.published and exists(select 1 from boundary_private.room_occupants mine where mine.stay_id=s.id and mine.user_id=uid)));
 return jsonb_build_object('editable',admin_access,'full_access',full_access,'stays',result,
  'members',case when admin_access then (select coalesce(jsonb_agg(jsonb_build_object('id',m.user_id,'name',coalesce(nullif(btrim(m.display_name),''),'Team member')) order by m.display_name,m.user_id),'[]'::jsonb) from public.memberships m where m.workspace_id=p_workspace) else '[]'::jsonb end,
  'audit',case when admin_access then (select coalesce(jsonb_agg(to_jsonb(a) order by a.occurred_at desc),'[]'::jsonb) from (select stay_id,actor_id,occurred_at,action,published from boundary_private.room_audit where workspace_id=p_workspace order by occurred_at desc limit 30) a) else '[]'::jsonb end);
end $$;

create function boundary_private.write_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); target uuid; old_revision int;
 in_date date; out_date date; review_date date; plan_label text; is_published boolean;
 room jsonb; member jsonb; room_label text; room_capacity int; room_id uuid;
 occupant uuid; chosen uuid[]:=array[]::uuid[]; labels text[]:=array[]::text[];
 idx int:=0; action_name text;
begin
 if uid is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 -- Serialize plan writes across a workspace; prevents conflicting stays and overbooking.
 perform 1 from public.workspaces where id=p_workspace for update;
 if not found then raise exception 'Workspace unavailable';end if;
 if p_stay is not null then
  select revision into old_revision from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace for update;
  if not found or p_revision is null or old_revision<>p_revision then raise exception 'Allocation changed. Refresh and retry.';end if;
 elsif p_revision is not null then raise exception 'Invalid new allocation';end if;
 if p_plan is null then
  if p_stay is null then raise exception 'Choose an accommodation stay';end if;
  delete from boundary_private.room_stays where id=p_stay and workspace_id=p_workspace;
  insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action) values(p_workspace,p_stay,uid,'removed');
  return p_stay;
 end if;
 if jsonb_typeof(p_plan) is distinct from 'object' or jsonb_typeof(p_plan->'rooms') is distinct from 'array' or jsonb_typeof(p_plan->'published') is distinct from 'boolean' then raise exception 'Invalid accommodation plan';end if;
 plan_label:=btrim(p_plan->>'label');in_date:=(p_plan->>'check_in')::date;out_date:=(p_plan->>'check_out')::date;
 review_date:=nullif(p_plan->>'review_on','')::date;is_published:=(p_plan->>'published')::boolean;
 if plan_label is null or char_length(plan_label) not between 1 and 120 or in_date is null or out_date is null or out_date<=in_date or (review_date is not null and review_date<out_date) or jsonb_array_length(p_plan->'rooms')>100 or (is_published and jsonb_array_length(p_plan->'rooms')=0) then raise exception 'Invalid stay dates, label or rooms';end if;
 -- Validate the entire plan before changing any record.
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  if jsonb_typeof(room) is distinct from 'object' or jsonb_typeof(room->'occupants') is distinct from 'array' or jsonb_typeof(room->'capacity') is distinct from 'number' then raise exception 'Invalid room';end if;
  room_label:=btrim(room->>'label');room_capacity:=(room->>'capacity')::int;
  if room_label is null or char_length(room_label) not between 1 and 80 or lower(room_label)=any(labels) or room_capacity not between 1 and 20 or jsonb_array_length(room->'occupants')>room_capacity then raise exception 'Invalid room label or capacity';end if;
  labels:=array_append(labels,lower(room_label));
  for member in select value from jsonb_array_elements(room->'occupants') loop
   if jsonb_typeof(member) is distinct from 'string' then raise exception 'Invalid occupant';end if;
   occupant:=(member#>>'{}')::uuid;
   if occupant=any(chosen) then raise exception 'A person can only occupy one room per stay';end if;
   if not exists(select 1 from public.memberships m where m.user_id=occupant and m.workspace_id=p_workspace) then raise exception 'Choose current workspace members';end if;
   if exists(select 1 from boundary_private.room_occupants o join boundary_private.room_stays s on s.id=o.stay_id where o.user_id=occupant and s.workspace_id=p_workspace and s.id is distinct from p_stay and s.check_in<out_date and in_date<s.check_out) then raise exception 'A person already has an overlapping accommodation stay';end if;
   chosen:=array_append(chosen,occupant);
  end loop;
 end loop;
 if p_stay is null then
  insert into boundary_private.room_stays(workspace_id,label,check_in,check_out,review_on,published)
  values(p_workspace,plan_label,in_date,out_date,review_date,is_published) returning id into target;
  action_name:='created';
 else
  target:=p_stay;
  update boundary_private.room_stays set label=plan_label,check_in=in_date,check_out=out_date,review_on=review_date,published=is_published,revision=revision+1 where id=target and workspace_id=p_workspace;
  delete from boundary_private.rooms where stay_id=target;
  action_name:='updated';
 end if;
 for room in select value from jsonb_array_elements(p_plan->'rooms') loop
  idx:=idx+1;
  insert into boundary_private.rooms(stay_id,label,capacity,sort_order) values(target,btrim(room->>'label'),(room->>'capacity')::int,idx) returning id into room_id;
  insert into boundary_private.room_occupants(stay_id,workspace_id,room_id,user_id)
  select target,p_workspace,room_id,(v#>>'{}')::uuid from jsonb_array_elements(room->'occupants') v;
 end loop;
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action,published) values(p_workspace,target,uid,action_name,is_published);
 return target;
end $$;

-- Log membership removals without retaining names or room contents. FK clears assignments.
create function boundary_private.audit_room_membership_removal() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 insert into boundary_private.room_audit(workspace_id,stay_id,actor_id,action)
 select old.workspace_id,o.stay_id,auth.uid(),'member_removed' from boundary_private.room_occupants o
 where o.workspace_id=old.workspace_id and o.user_id=old.user_id and exists(select 1 from public.workspaces w where w.id=old.workspace_id);
 return old;
end $$;
create trigger room_membership_removal before delete on public.memberships for each row execute function boundary_private.audit_room_membership_removal();
revoke all on function boundary_private.audit_room_membership_removal() from public,anon,authenticated;

-- Public invoker wrappers. Private schema is not in the REST exposed schemas.
-- No client table grants. The two internal functions independently enforce permissions.
grant usage on schema boundary_private to authenticated;
revoke all on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function boundary_private.read_room_plans(uuid),boundary_private.write_room_plan(uuid,uuid,int,jsonb) to authenticated;
create function public.boundary_room_plans(p_workspace uuid) returns jsonb
language sql stable security invoker set search_path='' as $$select boundary_private.read_room_plans(p_workspace)$$;
create function public.boundary_save_room_plan(p_workspace uuid,p_stay uuid,p_revision int,p_plan jsonb) returns uuid
language sql security invoker set search_path='' as $$select boundary_private.write_room_plan(p_workspace,p_stay,p_revision,p_plan)$$;
revoke all on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) from public,anon,authenticated;
grant execute on function public.boundary_room_plans(uuid),public.boundary_save_room_plan(uuid,uuid,int,jsonb) to authenticated;
commit;
