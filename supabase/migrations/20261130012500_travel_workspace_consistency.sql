-- Keep itinerary records scoped to the same workspace as their parent itinerary.
-- This prevents an item/member row from being reassigned across workspaces by changing
-- itinerary_id or workspace_id independently.

alter table public.travel_itineraries
  add constraint travel_itineraries_id_workspace_unique unique (id, workspace_id);

alter table public.travel_itinerary_items
  add constraint travel_items_itinerary_workspace_fk
  foreign key (itinerary_id, workspace_id)
  references public.travel_itineraries (id, workspace_id)
  on delete cascade;

alter table public.travel_itinerary_members
  add constraint travel_members_itinerary_workspace_fk
  foreign key (itinerary_id, workspace_id)
  references public.travel_itineraries (id, workspace_id)
  on delete cascade;

drop policy if exists travel_items_manage_update on public.travel_itinerary_items;
create policy travel_items_manage_update
on public.travel_itinerary_items
for update to authenticated
using (public.boundary_role(workspace_id) in ('admin','manager'))
with check (
  public.boundary_role(workspace_id) in ('admin','manager')
  and exists (
    select 1 from public.travel_itineraries t
    where t.id = travel_itinerary_items.itinerary_id
      and t.workspace_id = travel_itinerary_items.workspace_id
  )
);
