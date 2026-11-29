-- Link squad names to Boundary accounts (applied 2026-11-30 via the Supabase connection).
alter table public.squad_members add column if not exists user_id uuid references auth.users(id) on delete set null;
create unique index if not exists squad_members_one_per_user on public.squad_members(workspace_id, user_id) where user_id is not null;
create index if not exists squad_members_user_idx on public.squad_members(user_id);
-- boundary_guard_squad_updates now also stops coaches/captains changing user_id (managers only).
update public.member_contacts c set invitation_status = 'Joined'
from auth.users u where u.id = c.auth_user_id and u.last_sign_in_at is not null and c.invitation_status = 'Invited';
