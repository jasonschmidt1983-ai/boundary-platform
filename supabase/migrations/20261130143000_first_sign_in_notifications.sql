-- Notify workspace administrators/managers once when a member signs in for the first time.
create table if not exists public.first_sign_in_notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  first_signed_in_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
alter table public.first_sign_in_notifications enable row level security;
revoke all on public.first_sign_in_notifications from anon, authenticated;
grant all on public.first_sign_in_notifications to service_role;
create index if not exists first_sign_in_notifications_workspace_idx
  on public.first_sign_in_notifications(workspace_id, first_signed_in_at desc);
-- Existing accounts that have already signed in are grandfathered in, so rollout
-- does not generate a wave of notifications for the current team.
insert into public.first_sign_in_notifications (workspace_id, user_id)
select m.workspace_id, m.user_id
from public.memberships m
join auth.users u on u.id = m.user_id
where u.last_sign_in_at is not null
on conflict (workspace_id, user_id) do nothing;
