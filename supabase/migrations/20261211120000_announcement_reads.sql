-- Thumbs-up acknowledgements for announcements (applied 11 Dec 2026).
create table if not exists public.announcement_reads (
  announcement_id uuid not null references public.announcements(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  workspace_id uuid not null,
  display_name text,
  acknowledged_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index if not exists announcement_reads_workspace_idx on public.announcement_reads(workspace_id);
alter table public.announcement_reads enable row level security;
create or replace function public.announcement_reads_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.user_id := auth.uid();
  select a.workspace_id into new.workspace_id from public.announcements a where a.id = new.announcement_id;
  select m.display_name into new.display_name from public.memberships m where m.user_id = new.user_id and m.workspace_id = new.workspace_id;
  new.acknowledged_at := now();
  return new;
end $$;
drop trigger if exists announcement_reads_fill on public.announcement_reads;
create trigger announcement_reads_fill before insert on public.announcement_reads for each row execute function public.announcement_reads_fill();
create policy "members acknowledge for themselves" on public.announcement_reads for insert to authenticated
  with check (user_id = (select auth.uid()) and public.boundary_is_member(workspace_id));
create policy "see own, managers see all" on public.announcement_reads for select to authenticated
  using (user_id = (select auth.uid()) or public.boundary_role(workspace_id) in ('admin','manager'));
alter publication supabase_realtime add table public.announcement_reads;
