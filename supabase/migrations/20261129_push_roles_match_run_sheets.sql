-- Applied to project hjtpfnodnnssisekyfkz on 2026-11-28/29 via the Supabase connection.
-- Recorded here so the repository matches the live database.

-- Phone alerts
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_own_select on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_subscriptions_own_insert on public.push_subscriptions for insert to authenticated with check (user_id = auth.uid() and public.boundary_is_member(workspace_id));
create policy push_subscriptions_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon;
grant select, insert, delete on public.push_subscriptions to authenticated;
create table if not exists public.push_config (
  id int primary key default 1 check (id = 1), vapid_public text not null, vapid_private text not null,
  created_at timestamptz not null default now()
);
alter table public.push_config enable row level security;  -- no policies: Edge Function (service role) only
revoke all on public.push_config from anon, authenticated;

-- Vice-captain role (support is displayed as "Liaison / Support")
alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships add constraint memberships_role_check check (role = any (array['admin','manager','coach','captain','vice_captain','support','player']));
alter table public.member_contacts drop constraint if exists member_contacts_role_check;
alter table public.member_contacts add constraint member_contacts_role_check check (role = any (array['admin','manager','coach','captain','vice_captain','support','player']));
alter table public.run_sheet_items drop constraint if exists run_sheet_items_visible_to_check;
alter table public.run_sheet_items add constraint run_sheet_items_visible_to_check check (visible_to <@ array['admin','manager','coach','captain','vice_captain','support','player']);
-- (match_selections and squad_members policies and boundary_guard_squad_updates now include vice_captain)

-- Run sheet: captains and vice-captains see player and coaching steps
drop policy if exists "run sheet role visibility" on public.run_sheet_items;
create policy "run sheet role visibility" on public.run_sheet_items for select using (
  public.boundary_is_member(workspace_id) and (
    public.boundary_role(workspace_id) = any (array['admin','manager'])
    or 'everyone' = any (visible_to)
    or public.boundary_role(workspace_id) = any (visible_to)
    or (public.boundary_role(workspace_id) in ('captain','vice_captain')
        and ('coach' = any (visible_to) or 'captain' = any (visible_to) or 'player' = any (visible_to)))
  ));

-- Match-specific run-sheet steps (fixture_id null = standard plan for every match)
alter table public.run_sheet_items add column if not exists fixture_id uuid references public.tournament_fixtures(id) on delete cascade;
create index if not exists run_sheet_items_fixture_idx on public.run_sheet_items(fixture_id);

-- Performance: indexes on workspace/foreign keys; auth.uid() evaluated once per query in policies
create index if not exists announcements_workspace_idx on public.announcements(workspace_id);
create index if not exists events_workspace_idx on public.events(workspace_id);
create index if not exists match_selections_squad_member_idx on public.match_selections(squad_member_id);
create index if not exists member_contacts_auth_user_idx on public.member_contacts(auth_user_id);
create index if not exists memberships_workspace_idx on public.memberships(workspace_id);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);
create index if not exists push_subscriptions_workspace_idx on public.push_subscriptions(workspace_id);
create index if not exists run_sheet_items_workspace_idx on public.run_sheet_items(workspace_id);
create index if not exists squad_members_workspace_idx on public.squad_members(workspace_id);
create index if not exists tournament_fixtures_workspace_idx on public.tournament_fixtures(workspace_id);
-- memberships / push_subscriptions policies rewritten to use (select auth.uid())

-- Match-specific changes to a standard run-sheet step
alter table public.run_sheet_items add column if not exists replaces_id uuid references public.run_sheet_items(id) on delete cascade;
create index if not exists run_sheet_items_replaces_idx on public.run_sheet_items(replaces_id);
create unique index if not exists run_sheet_items_one_override_per_match on public.run_sheet_items(fixture_id, replaces_id) where replaces_id is not null;
