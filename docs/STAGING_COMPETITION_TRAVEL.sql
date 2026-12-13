-- STAGING ONLY. Apply after competition and travel sharing drafts, before room allocation.
begin;
alter table public.travel_itineraries add column competition_id uuid;
alter table public.travel_itineraries add constraint travel_competition_workspace_fk foreign key(workspace_id,competition_id) references public.boundary_competitions(workspace_id,id);
create index travel_competition_idx on public.travel_itineraries(workspace_id,competition_id);
-- Preserve the old atomic RPC for compatibility. The new wrapper shares its transaction.
-- Do not relabel old itineraries automatically; link only after administrator review.
create function public.boundary_save_scoped_itinerary(
 p_workspace uuid,p_itinerary uuid,p_expected_updated_at timestamptz,p_title text,p_departure text,p_arrival text,p_notes text,p_whole_team boolean,p_members uuid[],p_competition uuid
) returns uuid language plpgsql security invoker set search_path='' as $$
declare target uuid;
begin
 if auth.uid() is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 if p_competition is not null and not exists(select 1 from public.boundary_competitions c where c.workspace_id=p_workspace and c.id=p_competition) then raise exception 'Choose a tournament in this workspace';end if;
 target:=public.boundary_save_itinerary(p_workspace,p_itinerary,p_expected_updated_at,p_title,p_departure,p_arrival,p_notes,p_whole_team,p_members);
 update public.travel_itineraries set competition_id=p_competition where id=target and workspace_id=p_workspace;
 if not found then raise exception 'Itinerary association could not be saved';end if;
 return target;
end $$;
revoke all on function public.boundary_save_scoped_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.boundary_save_scoped_itinerary(uuid,uuid,timestamptz,text,text,text,text,boolean,uuid[],uuid) to authenticated;
commit;
