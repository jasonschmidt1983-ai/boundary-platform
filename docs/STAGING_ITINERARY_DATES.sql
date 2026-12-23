-- STAGING ONLY. Apply after STAGING_COMPETITION_TRAVEL.sql, before deploying the dated itinerary UI.
-- Existing records retain their assignments and may have no date. Old clients remain compatible.
begin;
alter table public.travel_itineraries add column travel_date date;
create function public.boundary_save_dated_itinerary(
 p_workspace uuid,p_itinerary uuid,p_expected_updated_at timestamptz,p_title text,p_departure text,p_arrival text,p_notes text,p_whole_team boolean,p_members uuid[],p_competition uuid,p_travel_date date
) returns uuid language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
 if auth.uid() is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 if p_travel_date is null then raise exception 'Choose a travel date';end if;
 target:=public.boundary_save_scoped_itinerary(p_workspace,p_itinerary,p_expected_updated_at,p_title,p_departure,p_arrival,p_notes,p_whole_team,p_members,p_competition);
 update public.travel_itineraries set travel_date=p_travel_date,updated_at=clock_timestamp() where id=target and workspace_id=p_workspace;
 if not found then raise exception 'Itinerary date could not be saved';end if;
 return target;
end $$;
revoke all on function public.boundary_save_dated_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[],uuid,date) from public,anon,authenticated;
grant execute on function public.boundary_save_dated_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[],uuid,date) to authenticated;
commit;
