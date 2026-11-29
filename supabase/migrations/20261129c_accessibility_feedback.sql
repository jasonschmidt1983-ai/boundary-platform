-- Accessibility problem reports (applied 2026-11-29 via the Supabase connection).
-- Members send reports and see their own; managers see, resolve and delete all.
create table if not exists public.accessibility_feedback (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reporter_name text, area text,
  message text not null check (char_length(message) between 1 and 4000),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now()
);
create index if not exists accessibility_feedback_workspace_idx on public.accessibility_feedback(workspace_id);
create index if not exists accessibility_feedback_user_idx on public.accessibility_feedback(user_id);
alter table public.accessibility_feedback enable row level security;
create policy a11y_feedback_insert on public.accessibility_feedback for insert to authenticated with check (user_id = (select auth.uid()) and public.boundary_is_member(workspace_id));
create policy a11y_feedback_read on public.accessibility_feedback for select to authenticated using (user_id = (select auth.uid()) or public.boundary_role(workspace_id) in ('admin','manager'));
create policy a11y_feedback_update on public.accessibility_feedback for update to authenticated using (public.boundary_role(workspace_id) in ('admin','manager')) with check (public.boundary_role(workspace_id) in ('admin','manager'));
create policy a11y_feedback_delete on public.accessibility_feedback for delete to authenticated using (public.boundary_role(workspace_id) in ('admin','manager'));
revoke all on public.accessibility_feedback from anon;
grant select, insert, update, delete on public.accessibility_feedback to authenticated;
