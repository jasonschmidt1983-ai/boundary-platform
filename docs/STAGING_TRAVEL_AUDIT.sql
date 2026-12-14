-- STAGING DRAFT ONLY. Apply after admin permissions. Do not apply to production.
begin;
create schema if not exists boundary_private;
revoke all on schema boundary_private from public, anon, authenticated;

create table public.travel_audit_log (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 occurred_at timestamptz not null default clock_timestamp(),
 actor_id uuid,
 itinerary_id uuid,
 item_id uuid,
 affected_user_id uuid,
 action text not null check(action in ('itinerary_created','itinerary_updated','itinerary_deleted','sharing_scope_changed','travel_step_added','travel_step_updated','travel_step_removed','traveller_granted','traveller_revoked','campaign_travel_updated')),
 sharing_scope text check(sharing_scope in ('whole_team','restricted')),
 check (sharing_scope is null or action in ('itinerary_created','sharing_scope_changed'))
);
create index travel_audit_workspace_time on public.travel_audit_log(workspace_id,occurred_at desc,id desc);
alter table public.travel_audit_log enable row level security;
revoke all on public.travel_audit_log from public, anon, authenticated;
grant select on public.travel_audit_log to authenticated;
create policy travel_audit_admin_read on public.travel_audit_log for select to authenticated
 using (public.boundary_role(workspace_id)='admin' and (select auth.jwt()->>'aal')='aal2');

-- Trigger-only privilege: insert metadata in same transaction as the change.
-- No direct execution or write permissions for browser roles. All names qualified.
create function boundary_private.capture_travel_audit() returns trigger
language plpgsql security definer set search_path='' as $$
declare
 rowdata jsonb;
 olddata jsonb;
 ws uuid;
 itin uuid;
 step uuid;
 affected uuid;
 event_name text;
 scope text;
 actor uuid := auth.uid();
begin
 if TG_TABLE_SCHEMA <> 'public' or TG_TABLE_NAME not in ('travel_itineraries','travel_itinerary_items','travel_itinerary_members','workspace_settings') then
  raise exception 'Unexpected audit source';
 end if;
 if TG_OP='DELETE' then rowdata:=to_jsonb(OLD); else rowdata:=to_jsonb(NEW); end if;
 if TG_OP='UPDATE' then
  olddata:=to_jsonb(OLD);
  if olddata->>'workspace_id' is distinct from rowdata->>'workspace_id' or olddata->>'id' is distinct from rowdata->>'id' or olddata->>'itinerary_id' is distinct from rowdata->>'itinerary_id' or olddata->>'user_id' is distinct from rowdata->>'user_id' then raise exception 'Audit source identity cannot be changed'; end if;
  if (olddata-'updated_at')=(rowdata-'updated_at') then return NEW; end if;
 end if;
 ws:=(rowdata->>'workspace_id')::uuid;
 if TG_TABLE_NAME='travel_itineraries' then
  itin:=(rowdata->>'id')::uuid;
  event_name:=case TG_OP when 'INSERT' then 'itinerary_created' when 'DELETE' then 'itinerary_deleted' else 'itinerary_updated' end;
  if TG_OP='UPDATE' and olddata->'whole_team' is distinct from rowdata->'whole_team' then
   event_name:='sharing_scope_changed';
  end if;
  if event_name in ('itinerary_created','sharing_scope_changed') then scope:=case when (rowdata->>'whole_team')::boolean then 'whole_team' else 'restricted' end; end if;
 elsif TG_TABLE_NAME='travel_itinerary_items' then
  itin:=(rowdata->>'itinerary_id')::uuid;step:=(rowdata->>'id')::uuid;
  event_name:=case TG_OP when 'INSERT' then 'travel_step_added' when 'DELETE' then 'travel_step_removed' else 'travel_step_updated' end;
 elsif TG_TABLE_NAME='travel_itinerary_members' then
  itin:=(rowdata->>'itinerary_id')::uuid;affected:=(rowdata->>'user_id')::uuid;
  event_name:=case TG_OP when 'INSERT' then 'traveller_granted' when 'DELETE' then 'traveller_revoked' else null end;
 else
  if TG_OP='UPDATE' and olddata->'travel_details' is not distinct from rowdata->'travel_details' then return NEW; end if;
  event_name:='campaign_travel_updated';
 end if;
 if event_name is null then raise exception 'Unexpected audit operation'; end if;
 -- Workspace cascades are excluded once the workspace no longer exists.
 if exists(select 1 from public.workspaces w where w.id=ws) then
  insert into public.travel_audit_log(workspace_id,actor_id,itinerary_id,item_id,affected_user_id,action,sharing_scope)
  values(ws,actor,itin,step,affected,event_name,scope);
 end if;
 if TG_OP='DELETE' then return OLD; end if;
 return NEW;
end $$;
revoke all on function boundary_private.capture_travel_audit() from public,anon,authenticated;
create trigger audit_travel_itineraries after insert or update or delete on public.travel_itineraries for each row execute function boundary_private.capture_travel_audit();
create trigger audit_travel_steps after insert or update or delete on public.travel_itinerary_items for each row execute function boundary_private.capture_travel_audit();
create trigger audit_travel_members after insert or delete on public.travel_itinerary_members for each row execute function boundary_private.capture_travel_audit();
create trigger audit_campaign_travel after insert or update or delete on public.workspace_settings for each row execute function boundary_private.capture_travel_audit();
commit;
