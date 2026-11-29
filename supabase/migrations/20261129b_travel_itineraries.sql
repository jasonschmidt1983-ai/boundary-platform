-- Travel itineraries (applied to project hjtpfnodnnssisekyfkz on 2026-11-29 via the Supabase connection).
-- One itinerary per travelling group. Managers see/edit all; others see only itineraries
-- they are assigned to or ones shared with the whole team. Logistics only.
create table if not exists public.travel_itineraries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null, departure_location text, arrival_location text, notes text,
  whole_team boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.travel_itinerary_members (
  itinerary_id uuid not null references public.travel_itineraries(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  primary key (itinerary_id, user_id)
);
create table if not exists public.travel_itinerary_items (
  id uuid primary key default gen_random_uuid(),
  itinerary_id uuid not null references public.travel_itineraries(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_date date, item_time text, title text not null, from_location text, to_location text, detail text,
  sort_order int not null default 0, created_at timestamptz not null default now()
);
create index if not exists travel_itineraries_workspace_idx on public.travel_itineraries(workspace_id);
create index if not exists travel_itinerary_members_user_idx on public.travel_itinerary_members(user_id);
create index if not exists travel_itinerary_members_workspace_idx on public.travel_itinerary_members(workspace_id);
create index if not exists travel_itinerary_items_itinerary_idx on public.travel_itinerary_items(itinerary_id);
create index if not exists travel_itinerary_items_workspace_idx on public.travel_itinerary_items(workspace_id);

create or replace function public.boundary_can_see_itinerary(target uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.travel_itineraries t
    where t.id = target and public.boundary_is_member(t.workspace_id) and (
      public.boundary_role(t.workspace_id) in ('admin','manager') or t.whole_team
      or exists (select 1 from public.travel_itinerary_members m where m.itinerary_id = t.id and m.user_id = (select auth.uid()))
    ));
$$;
revoke execute on function public.boundary_can_see_itinerary(uuid) from anon, public;
grant execute on function public.boundary_can_see_itinerary(uuid) to authenticated;

alter table public.travel_itineraries enable row level security;
alter table public.travel_itinerary_members enable row level security;
alter table public.travel_itinerary_items enable row level security;
create policy travel_itineraries_read on public.travel_itineraries for select to authenticated using (public.boundary_can_see_itinerary(id));
create policy travel_itineraries_manage_insert on public.travel_itineraries for insert to authenticated with check (public.boundary_role(workspace_id) in ('admin','manager'));
create policy travel_itineraries_manage_update on public.travel_itineraries for update to authenticated using (public.boundary_role(workspace_id) in ('admin','manager')) with check (public.boundary_role(workspace_id) in ('admin','manager'));
create policy travel_itineraries_manage_delete on public.travel_itineraries for delete to authenticated using (public.boundary_role(workspace_id) in ('admin','manager'));
create policy travel_items_read on public.travel_itinerary_items for select to authenticated using (public.boundary_can_see_itinerary(itinerary_id));
create policy travel_items_manage_insert on public.travel_itinerary_items for insert to authenticated with check (public.boundary_role(workspace_id) in ('admin','manager') and exists (select 1 from public.travel_itineraries t where t.id = itinerary_id and t.workspace_id = travel_itinerary_items.workspace_id));
create policy travel_items_manage_update on public.travel_itinerary_items for update to authenticated using (public.boundary_role(workspace_id) in ('admin','manager')) with check (public.boundary_role(workspace_id) in ('admin','manager'));
create policy travel_items_manage_delete on public.travel_itinerary_items for delete to authenticated using (public.boundary_role(workspace_id) in ('admin','manager'));
create policy travel_members_read on public.travel_itinerary_members for select to authenticated using (public.boundary_role(workspace_id) in ('admin','manager') or user_id = (select auth.uid()));
create policy travel_members_manage_insert on public.travel_itinerary_members for insert to authenticated with check (public.boundary_role(workspace_id) in ('admin','manager') and exists (select 1 from public.travel_itineraries t where t.id = itinerary_id and t.workspace_id = travel_itinerary_members.workspace_id));
create policy travel_members_manage_delete on public.travel_itinerary_members for delete to authenticated using (public.boundary_role(workspace_id) in ('admin','manager'));
revoke all on public.travel_itineraries, public.travel_itinerary_members, public.travel_itinerary_items from anon;
grant select, insert, update, delete on public.travel_itineraries, public.travel_itinerary_items to authenticated;
grant select, insert, delete on public.travel_itinerary_members to authenticated;

-- 2026-11-30 fix: the read policy looked rows up by id through a function, which cannot see a row
-- being inserted (insert ... returning failed with an RLS error), and checking assignments inline
-- caused a policy loop with travel_itinerary_members. Use a column-based check plus a helper.
create or replace function public.boundary_assigned_to_itinerary(target uuid) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.travel_itinerary_members m where m.itinerary_id = target and m.user_id = (select auth.uid()));
$$;
revoke execute on function public.boundary_assigned_to_itinerary(uuid) from anon, public;
grant execute on function public.boundary_assigned_to_itinerary(uuid) to authenticated;
drop policy if exists travel_itineraries_read on public.travel_itineraries;
create policy travel_itineraries_read on public.travel_itineraries for select to authenticated using (
  public.boundary_is_member(workspace_id) and (
    public.boundary_role(workspace_id) in ('admin','manager') or whole_team or public.boundary_assigned_to_itinerary(id)));
