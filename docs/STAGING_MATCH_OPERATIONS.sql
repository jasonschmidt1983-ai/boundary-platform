-- STAGING DRAFT ONLY. Review on a disposable database before generating a migration.
begin;
create table if not exists public.boundary_competitions (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 title text not null check (char_length(btrim(title)) between 1 and 120),
 location text check (char_length(location)<=200),
 kind text not null check(kind in ('tournament','series','practice','community','other')),
 start_date date,
 end_date date,
 archived boolean not null default false,
 revision integer not null default 0 check(revision>=0),
 created_at timestamptz not null default now(),
 unique(workspace_id,id),
 check(start_date is null or end_date is null or end_date>=start_date)
);
alter table public.boundary_competitions enable row level security;
revoke all on public.boundary_competitions from anon,authenticated;
grant select,insert,update on public.boundary_competitions to authenticated;
create policy "competition_member_read" on public.boundary_competitions for select to authenticated
 using(public.boundary_is_member(workspace_id));
create policy "competition_manager_insert" on public.boundary_competitions for insert to authenticated
 with check(public.boundary_role(workspace_id) in ('admin','manager'));
create policy "competition_manager_update" on public.boundary_competitions for update to authenticated
 using(public.boundary_role(workspace_id) in ('admin','manager'))
 with check(public.boundary_role(workspace_id) in ('admin','manager'));

alter table public.tournament_fixtures
 add column competition_id uuid,
 add column score_state text,
 add column score_result text,
 add column score_revision integer not null default 0,
 add column act_runs integer,
 add column act_wickets integer,
 add column act_balls integer,
 add column opponent_runs integer,
 add column opponent_wickets integer,
 add column opponent_balls integer,
 add constraint fixture_competition_workspace_fk foreign key(workspace_id,competition_id) references public.boundary_competitions(workspace_id,id),
 add constraint fixture_score_state check (score_state is null or score_state in ('live','final')),
 add constraint fixture_score_revision check(score_revision>=0),
 add constraint fixture_score_result check (
  (score_state is null and score_result is null) or
  (score_state='live' and score_result is null and status not in ('completed','cancelled')) or
  (score_state='final' and score_result is not null and char_length(btrim(score_result)) between 1 and 300 and status='completed')
 ),
 add constraint fixture_act_innings check ((act_runs is null and act_wickets is null and act_balls is null) or (act_runs is not null and act_wickets is not null and act_balls is not null and act_runs between 0 and 9999 and act_wickets between 0 and 10 and act_balls between 0 and 5999)),
 add constraint fixture_opponent_innings check ((opponent_runs is null and opponent_wickets is null and opponent_balls is null) or (opponent_runs is not null and opponent_wickets is not null and opponent_balls is not null and opponent_runs between 0 and 9999 and opponent_wickets between 0 and 10 and opponent_balls between 0 and 5999)),
 add constraint fixture_score_presence check (
 (score_state is null and act_runs is null and opponent_runs is null) or
 (score_state='live' and (act_runs is not null or opponent_runs is not null)) or
 score_state='final'
 );
create index fixture_competition_idx on public.tournament_fixtures(workspace_id,competition_id);
create index competitions_workspace_idx on public.boundary_competitions(workspace_id);
-- Existing fixture member-read and manager-write RLS policies remain in force.
-- Existing fixtures remain unassigned and retain their notes, selections and run sheets.
commit;
