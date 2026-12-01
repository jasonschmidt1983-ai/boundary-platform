-- Availability check: players say whether they can make each match or training session.
-- Players answer for themselves (their squad name must be linked to their account).
-- Managers can also answer on a player's behalf (for players who tell them in person).
-- Managers, coaches, captains and vice-captains see everyone's answers; players see only their own.
create table if not exists public.availability (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  item_type text not null check (item_type in ('fixture','event')),
  item_id uuid not null,
  squad_member_id uuid not null references public.squad_members(id) on delete cascade,
  status text not null check (status in ('yes','no','maybe')),
  note text check (note is null or char_length(note) <= 200),
  updated_by uuid references auth.users(id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, item_type, item_id, squad_member_id)
);
create index if not exists availability_item_idx on public.availability(item_type, item_id);

create or replace function public.boundary_is_my_squad_member(target uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists(select 1 from public.squad_members where id = target and user_id = auth.uid()); $$;
revoke execute on function public.boundary_is_my_squad_member(uuid) from public, anon;
grant execute on function public.boundary_is_my_squad_member(uuid) to authenticated;

-- Removing a match or event clears its answers.
create or replace function public.boundary_clear_availability()
returns trigger language plpgsql security definer set search_path = public
as $$ begin
  delete from public.availability where item_id = old.id and item_type = tg_argv[0];
  return old;
end $$;
drop trigger if exists clear_fixture_availability on public.tournament_fixtures;
create trigger clear_fixture_availability after delete on public.tournament_fixtures
for each row execute function public.boundary_clear_availability('fixture');
drop trigger if exists clear_event_availability on public.events;
create trigger clear_event_availability after delete on public.events
for each row execute function public.boundary_clear_availability('event');

alter table public.availability enable row level security;
drop policy if exists "availability_read" on public.availability;
create policy "availability_read" on public.availability for select using (
  public.boundary_role(workspace_id) in ('admin','manager','coach','captain','vice_captain')
  or (public.boundary_is_member(workspace_id) and public.boundary_is_my_squad_member(squad_member_id))
);
drop policy if exists "availability_insert" on public.availability;
create policy "availability_insert" on public.availability for insert with check (
  public.boundary_role(workspace_id) in ('admin','manager')
  or (public.boundary_is_member(workspace_id) and public.boundary_is_my_squad_member(squad_member_id))
);
drop policy if exists "availability_update" on public.availability;
create policy "availability_update" on public.availability for update using (
  public.boundary_role(workspace_id) in ('admin','manager')
  or (public.boundary_is_member(workspace_id) and public.boundary_is_my_squad_member(squad_member_id))
) with check (
  public.boundary_role(workspace_id) in ('admin','manager')
  or (public.boundary_is_member(workspace_id) and public.boundary_is_my_squad_member(squad_member_id))
);
drop policy if exists "availability_delete" on public.availability;
create policy "availability_delete" on public.availability for delete using (
  public.boundary_role(workspace_id) in ('admin','manager')
  or (public.boundary_is_member(workspace_id) and public.boundary_is_my_squad_member(squad_member_id))
);
grant select, insert, update, delete on public.availability to authenticated;
revoke all on public.availability from anon;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='availability') then
    alter publication supabase_realtime add table public.availability;
  end if;
end $$;
-- Trigger helper is not callable directly.
revoke execute on function public.boundary_clear_availability() from public, anon, authenticated;
