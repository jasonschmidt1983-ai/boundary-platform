-- Boundary: single-workspace initial schema.
-- Run this whole file in Supabase Dashboard > SQL Editor.
-- Keep private/medical/classification/emergency-contact and individual travel data out of Boundary.

create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key,
  name text not null,
  created_at timestamptz not null default now()
);

insert into public.workspaces (id,name)
values ('a0402700-0000-4000-8000-000000000001','Blind Cricket ACT')
on conflict (id) do nothing;

create table if not exists public.memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  role text not null check (role in ('admin','manager','coach','captain','support','player')),
  display_name text,
  created_at timestamptz not null default now(),
  primary key (user_id,workspace_id)
);


create or replace function public.boundary_role(target_workspace uuid default 'a0402700-0000-4000-8000-000000000001')
returns text language sql stable security definer set search_path = public
as $$
  select role from public.memberships
  where user_id = auth.uid() and workspace_id = target_workspace
  limit 1;
$$;

create or replace function public.boundary_is_member(target_workspace uuid default 'a0402700-0000-4000-8000-000000000001')
returns boolean language sql stable security definer set search_path = public
as $$
  select exists(select 1 from public.memberships where user_id = auth.uid() and workspace_id = target_workspace);
$$;

-- Workspace records are visible only to authenticated workspace members.
alter table public.workspaces enable row level security;
drop policy if exists "workspace_member_read" on public.workspaces;
create policy "workspace_member_read" on public.workspaces
for select using (public.boundary_is_member(id));

-- Keep SECURITY DEFINER helpers callable by signed-in users only.
revoke execute on function public.boundary_is_member(uuid) from public, anon;
grant execute on function public.boundary_is_member(uuid) to authenticated;
revoke execute on function public.boundary_role(uuid) from public, anon;
grant execute on function public.boundary_role(uuid) to authenticated;



-- Private contact directory: only administrators and managers may read it.
create table if not exists public.member_contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,
  mobile text,
  display_name text not null,
  role text not null check (role in ('admin','manager','coach','captain','support','player')),
  invitation_status text not null default 'Invited',
  auth_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);
alter table public.member_contacts enable row level security;
drop policy if exists "manager contact directory read" on public.member_contacts;
create policy "manager contact directory read" on public.member_contacts for select
using (public.boundary_role(workspace_id) in ('admin','manager'));


create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  event_date date not null,
  time text,
  location text,
  type text not null default 'Training',
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  body text not null,
  author_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.squad_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  display_name text not null,
  display_order integer not null default 0,
  selected_for_match boolean not null default false,
  batting_order integer,
  created_at timestamptz not null default now()
);

alter table public.squad_members add column if not exists selected_for_match boolean not null default false;
alter table public.squad_members add column if not exists batting_order integer;

-- A separate selection record per fixture keeps one match's team independent of the next.
create table if not exists public.match_selections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fixture_key text not null,
  squad_member_id uuid not null references public.squad_members(id) on delete cascade,
  selected_for_match boolean not null default false,
  batting_order integer,
  updated_at timestamptz not null default now(),
  unique (workspace_id, fixture_key, squad_member_id)
);

alter table public.match_selections add column if not exists published boolean not null default false;
alter table public.match_selections add column if not exists updated_at timestamptz not null default now();

create table if not exists public.run_sheet_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  time text,
  title text not null,
  detail text,
  visible_to text[] not null default array['player','manager','coach','support'],
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint valid_run_sheet_roles check (visible_to <@ array['admin','manager','coach','captain','support','player','everyone']::text[])
);

create table if not exists public.workspace_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  travel_details jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Structured tournament fixtures: each match can be managed independently.
create table if not exists public.tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  fixture_date date,
  start_time time,
  match_label text not null,
  opponent text,
  venue text,
  notes text,
  status text not null default 'scheduled'
    check (status in ('scheduled','time_tbc','venue_tbc','completed','cancelled')),
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


alter table public.memberships enable row level security;
alter table public.events enable row level security;
alter table public.announcements enable row level security;
alter table public.squad_members enable row level security;
alter table public.run_sheet_items enable row level security;
alter table public.workspace_settings enable row level security;
alter table public.tournament_fixtures enable row level security;

-- Members can see only their own membership row. Admins can see workspace memberships.
drop policy if exists "membership self or admin read" on public.memberships;
create policy "membership self or admin read" on public.memberships for select
using (user_id = auth.uid() or public.boundary_role(workspace_id) = 'admin');

-- Workspace members can read team information. Only admin/manager can change it.
do $$
declare t text;
begin
  foreach t in array array['events','announcements','workspace_settings'] loop
    execute format('drop policy if exists %I on public.%I', t||'_member_read',t);
    execute format('create policy %I on public.%I for select using (public.boundary_is_member(workspace_id))', t||'_member_read',t);
    execute format('drop policy if exists %I on public.%I', t||'_manager_insert',t);
    execute format('create policy %I on public.%I for insert with check (public.boundary_role(workspace_id) in (''admin'',''manager''))', t||'_manager_insert',t);
    execute format('drop policy if exists %I on public.%I', t||'_manager_update',t);
    execute format('create policy %I on public.%I for update using (public.boundary_role(workspace_id) in (''admin'',''manager'')) with check (public.boundary_role(workspace_id) in (''admin'',''manager''))', t||'_manager_update',t);
    execute format('drop policy if exists %I on public.%I', t||'_manager_delete',t);
    execute format('create policy %I on public.%I for delete using (public.boundary_role(workspace_id) in (''admin'',''manager''))', t||'_manager_delete',t);
  end loop;
end $$;

-- Tournament fixtures are visible to workspace members; only managers/admins maintain them.
drop policy if exists "tournament_fixtures_member_read" on public.tournament_fixtures;
create policy "tournament_fixtures_member_read" on public.tournament_fixtures
for select using (public.boundary_is_member(workspace_id));
drop policy if exists "tournament_fixtures_manager_insert" on public.tournament_fixtures;
create policy "tournament_fixtures_manager_insert" on public.tournament_fixtures
for insert with check (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "tournament_fixtures_manager_update" on public.tournament_fixtures;
create policy "tournament_fixtures_manager_update" on public.tournament_fixtures
for update using (public.boundary_role(workspace_id) in ('admin','manager'))
with check (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "tournament_fixtures_manager_delete" on public.tournament_fixtures;
create policy "tournament_fixtures_manager_delete" on public.tournament_fixtures
for delete using (public.boundary_role(workspace_id) in ('admin','manager'));

-- Squad roster: managers/admins manage membership; coaches/captains manage match selection.
-- Fixture-specific team selection permissions.
alter table public.match_selections enable row level security;
drop policy if exists "match_selections_member_read" on public.match_selections;
create policy "match_selections_member_read" on public.match_selections for select
using (
  public.boundary_is_member(workspace_id)
  and (
    public.boundary_role(workspace_id) in ('admin','manager','coach','captain')
    or published = true
  )
);
drop policy if exists "match_selections_team_edit" on public.match_selections;
create policy "match_selections_team_edit" on public.match_selections for insert
with check (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'));
drop policy if exists "match_selections_team_update" on public.match_selections;
create policy "match_selections_team_update" on public.match_selections for update
using (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'))
with check (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'));
drop policy if exists "match_selections_team_delete" on public.match_selections;
create policy "match_selections_team_delete" on public.match_selections for delete
using (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'));

drop policy if exists "squad_members_member_read" on public.squad_members;
create policy "squad_members_member_read" on public.squad_members for select
using (public.boundary_is_member(workspace_id));
drop policy if exists "squad_members_manager_update" on public.squad_members;
drop policy if exists "squad_members_manager_insert" on public.squad_members;
create policy "squad_members_manager_insert" on public.squad_members for insert
with check (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "squad_members_manager_delete" on public.squad_members;
create policy "squad_members_manager_delete" on public.squad_members for delete
using (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "squad_members_selection_update" on public.squad_members;
create policy "squad_members_selection_update" on public.squad_members for update
using (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'))
with check (public.boundary_role(workspace_id) in ('admin','manager','coach','captain'));

create or replace function public.boundary_guard_squad_updates()
returns trigger language plpgsql security definer set search_path=public
as $$
declare v_boundary_role text;
begin
  v_boundary_role := public.boundary_role(old.workspace_id);
  if v_boundary_role in ('coach','captain') and (
    new.id is distinct from old.id or
    new.workspace_id is distinct from old.workspace_id or
    new.display_name is distinct from old.display_name or
    new.display_order is distinct from old.display_order or
    new.created_at is distinct from old.created_at
  ) then
    raise exception 'Coaches and captains may only change match selection and batting order.';
  end if;
  return new;
end;
$$;
revoke execute on function public.boundary_guard_squad_updates() from public, anon, authenticated;

drop trigger if exists boundary_guard_squad_updates on public.squad_members;
create trigger boundary_guard_squad_updates before update on public.squad_members
for each row execute function public.boundary_guard_squad_updates();

drop policy if exists "run sheet role visibility" on public.run_sheet_items;
create policy "run sheet role visibility" on public.run_sheet_items for select
using (
  public.boundary_is_member(workspace_id)
  and (
    public.boundary_role(workspace_id) in ('admin','manager')
    or 'everyone' = any(visible_to)
    or public.boundary_role(workspace_id) = any(visible_to)
  )
);
drop policy if exists "run sheet manager insert" on public.run_sheet_items;
create policy "run sheet manager insert" on public.run_sheet_items for insert
with check (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "run sheet manager update" on public.run_sheet_items;
create policy "run sheet manager update" on public.run_sheet_items for update
using (public.boundary_role(workspace_id) in ('admin','manager'))
with check (public.boundary_role(workspace_id) in ('admin','manager'));
drop policy if exists "run sheet manager delete" on public.run_sheet_items;
create policy "run sheet manager delete" on public.run_sheet_items for delete
using (public.boundary_role(workspace_id) in ('admin','manager'));

insert into public.workspace_settings(workspace_id,travel_details)
values ('a0402700-0000-4000-8000-000000000001',
'{"title":"NCIC 2027","dates":"10–15 January 2027","destination":"Ballarat, Victoria","overview":"National Cricket Inclusion Championships","departure":"Travel details to be confirmed","accommodation":"Team accommodation details to be confirmed","transport":"Group transport details to be confirmed"}'::jsonb)
on conflict (workspace_id) do nothing;

insert into public.run_sheet_items(workspace_id,time,title,detail,visible_to,sort_order)
select 'a0402700-0000-4000-8000-000000000001',v.time,v.title,v.detail,v.visible_to,v.sort_order
from (values
('7:15 am','Manager and support staff arrive','Check venue access, confirm team area and prepare the day.',array['admin','manager','support']::text[],1),
('7:30 am','Player arrival and change rooms','Players arrive, get changed and prepare personal equipment.',array['admin','manager','coach','support','player']::text[],2),
('7:50 am','Move to team tent','Bring player bags, water, chairs and personal gear to the team area.',array['admin','manager','coach','support','player']::text[],3),
('8:00 am','Equipment set-up','Bring cricket equipment across and complete the equipment check.',array['admin','manager','support']::text[],4),
('8:05 am','Match paperwork','Manager prepares match paperwork and confirms team details.',array['admin','manager']::text[],5),
('8:15 am','Warm-up','Coach leads the planned warm-up and preparation drills.',array['admin','manager','coach','player']::text[],6),
('8:40 am','Team briefing','Listen to the coach, confirm roles and focus on the match plan.',array['admin','manager','coach','player']::text[],7),
('8:50 am','Final preparations and toss','Captain attends the toss. Team completes final preparations.',array['admin','manager','coach','player']::text[],8),
('9:00 am','Match commences','Be ready to play. Focus on the game and support your teammates.',array['admin','manager','coach','player']::text[],9),
('Innings break','Team regroup','Coach-led reset, refreshments and preparation for the next innings.',array['admin','manager','coach','player']::text[],10),
('After match','Debrief and pack-up','Team debrief, equipment return and preparation for the next fixture.',array['admin','manager','coach','support','player']::text[],11)
) as v(time,title,detail,visible_to,sort_order)
where not exists(select 1 from public.run_sheet_items x where x.workspace_id='a0402700-0000-4000-8000-000000000001');

-- Enable Realtime for shared updates.
do $$ begin
  alter publication supabase_realtime add table public.tournament_fixtures;
exception when duplicate_object then null; when undefined_object then null; end $$;

do $$ begin
  alter publication supabase_realtime add table public.match_selections;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.announcements;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.squad_members;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.run_sheet_items;
exception when duplicate_object then null; when undefined_object then null; end $$;
