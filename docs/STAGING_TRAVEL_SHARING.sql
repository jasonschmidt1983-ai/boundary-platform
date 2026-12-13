-- STAGING ONLY. Requires admin permissions, audit, retention, and administrator MFA.
begin;
-- Existing orphaned assignments must be reviewed before this constraint is validated.
alter table public.travel_itinerary_members add constraint travel_member_current_workspace_fk
 foreign key(user_id,workspace_id) references public.memberships(user_id,workspace_id) on delete cascade;
-- Keep invoker privileges and existing RLS. No service-role escalation.
create function public.boundary_save_itinerary(
 p_workspace uuid,p_itinerary uuid,p_expected_updated_at timestamptz,
 p_title text,p_departure text,p_arrival text,p_notes text,p_whole_team boolean,p_members uuid[]
) returns uuid language plpgsql security invoker set search_path='' as $$
declare
 target uuid;
 prior timestamptz;
 chosen uuid[] := coalesce(p_members,array[]::uuid[]);
begin
 if auth.uid() is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 if p_whole_team is null or p_title is null or char_length(btrim(p_title)) not between 1 and 160 or coalesce(char_length(p_departure),0)>300 or coalesce(char_length(p_arrival),0)>300 or coalesce(char_length(p_notes),0)>4000 then raise exception 'Invalid itinerary details';end if;
 if cardinality(chosen)>200 or array_position(chosen,null) is not null or (p_whole_team and cardinality(chosen)>0) then raise exception 'Invalid sharing selection';end if;
 if exists(select 1 from unnest(chosen) as u(id) where not exists(select 1 from public.memberships m where m.workspace_id=p_workspace and m.user_id=u.id)) then raise exception 'Choose current members of this workspace';end if;
 if p_itinerary is null then
  if p_expected_updated_at is not null then raise exception 'Invalid new itinerary';end if;
  insert into public.travel_itineraries(workspace_id,title,departure_location,arrival_location,notes,whole_team,updated_at)
  values(p_workspace,btrim(p_title),nullif(btrim(p_departure),''),nullif(btrim(p_arrival),''),nullif(btrim(p_notes),''),p_whole_team,clock_timestamp()) returning id into target;
 else
  select updated_at into prior from public.travel_itineraries where id=p_itinerary and workspace_id=p_workspace for update;
  if not found or p_expected_updated_at is null or prior is distinct from p_expected_updated_at then raise exception 'Itinerary changed or is no longer available. Refresh and retry.';end if;
  update public.travel_itineraries set title=btrim(p_title),departure_location=nullif(btrim(p_departure),''),arrival_location=nullif(btrim(p_arrival),''),notes=nullif(btrim(p_notes),''),whole_team=p_whole_team,updated_at=clock_timestamp() where id=p_itinerary and workspace_id=p_workspace returning id into target;
  if target is null then raise exception 'Itinerary update denied';end if;
 end if;
 delete from public.travel_itinerary_members where itinerary_id=target and workspace_id=p_workspace and not(user_id=any(chosen));
 insert into public.travel_itinerary_members(itinerary_id,user_id,workspace_id)
 select target,u.id,p_workspace from (select distinct unnest(chosen) as id) u
 on conflict(itinerary_id,user_id) do nothing;
 if (select count(*) from public.travel_itinerary_members where itinerary_id=target and workspace_id=p_workspace)<>(select count(distinct id) from unnest(chosen) u(id)) then raise exception 'Sharing verification failed';end if;
 return target;
end $$;
revoke all on function public.boundary_save_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[]) from public,anon,authenticated;
grant execute on function public.boundary_save_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[]) to authenticated;
commit;
