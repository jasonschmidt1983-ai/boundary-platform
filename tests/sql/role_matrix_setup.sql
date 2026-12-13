-- Extend disposable SQL harness with policy-compatible tables. No real account data.
create function public.boundary_is_member(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.test_members where workspace_id=target and user_id=auth.uid())$$;
create function public.boundary_is_my_squad_member(target uuid) returns boolean language sql stable as $$select false$$;
create function public.boundary_assigned_to_itinerary(target uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.travel_itinerary_members where itinerary_id=target and user_id=auth.uid())$$;
create function public.boundary_can_see_itinerary(target uuid) returns boolean language sql stable as $$select false$$;
-- Stub non-travel tables only to load the exact draft policies unchanged.
create table public.events(workspace_id uuid);
create table public.announcements(workspace_id uuid);
create table public.tournament_fixtures(workspace_id uuid);
create table public.squad_members(workspace_id uuid);
create table public.run_sheet_items(workspace_id uuid);
create table public.accessibility_feedback(workspace_id uuid,user_id uuid);
create table public.announcement_reads(workspace_id uuid,user_id uuid);
create table public.availability(workspace_id uuid,squad_member_id uuid);
create table public.match_selections(id uuid primary key default gen_random_uuid(),workspace_id uuid,published boolean default false);
create table public.member_contacts(workspace_id uuid);
create table public.boundary_competitions(workspace_id uuid);
alter table public.travel_itineraries enable row level security;
alter table public.travel_itinerary_members enable row level security;
alter table public.travel_itinerary_items enable row level security;
alter table public.memberships enable row level security;
alter table public.match_selections enable row level security;
alter table public.member_contacts enable row level security;
alter table public.workspace_settings enable row level security;
create policy membership_read on public.memberships for select to authenticated using(user_id=auth.uid() or public.boundary_role(workspace_id)='admin');
create policy travel_items_read on public.travel_itinerary_items for select to authenticated using(public.boundary_can_see_itinerary(itinerary_id));
create policy settings_read on public.workspace_settings for select to authenticated using(public.boundary_is_member(workspace_id));
grant select,insert,update,delete on public.match_selections,public.travel_itinerary_items,public.workspace_settings to authenticated;
grant select on public.member_contacts to authenticated;
alter table public.travel_itineraries add unique(id,workspace_id);
alter table public.travel_itinerary_items add foreign key(itinerary_id,workspace_id) references public.travel_itineraries(id,workspace_id) on delete cascade;
alter table public.travel_itinerary_members add foreign key(itinerary_id,workspace_id) references public.travel_itineraries(id,workspace_id) on delete cascade;
-- A distinct workspace for role tests.
insert into public.workspaces values ('10000000-0000-0000-0000-000000000004');
insert into public.test_members values
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000010','admin'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000011','coach'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000012','captain'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000013','player'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000014','player'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000015','manager'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000016','vice_captain');
insert into public.memberships select user_id,workspace_id from public.test_members where workspace_id='10000000-0000-0000-0000-000000000004';
insert into public.member_contacts values ('10000000-0000-0000-0000-000000000004');
