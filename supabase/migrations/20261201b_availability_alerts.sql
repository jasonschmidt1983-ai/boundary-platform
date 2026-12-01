-- Availability alerts (applied 2026-12-01 via the Supabase connection).
-- 1. Admins and managers get a phone alert when a player first says "I'm in", and whenever a player changes an answer.
-- 2. Two days before each match or session, players who have not answered get one reminder.
-- Both are sent by the availability-alerts Edge Function. These tables only stop repeat alerts.
create table if not exists public.availability_alerts_sent (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('in','reminder')),
  item_type text not null check (item_type in ('fixture','event')),
  item_id uuid not null,
  squad_member_id uuid not null references public.squad_members(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (kind, item_type, item_id, squad_member_id)
);
alter table public.availability_alerts_sent enable row level security; -- no policies: Edge Function only
revoke all on public.availability_alerts_sent from anon, authenticated;

-- Shared key so only the daily schedule can trigger reminders.
create table if not exists public.availability_cron_key (
  id int primary key default 1 check (id = 1),
  key text not null default encode(gen_random_bytes(24), 'hex')
);
insert into public.availability_cron_key (id) values (1) on conflict (id) do nothing;
alter table public.availability_cron_key enable row level security; -- no policies
revoke all on public.availability_cron_key from anon, authenticated;

-- Daily at 22:00 UTC (9 am Canberra in summer, 8 am in winter).
create extension if not exists pg_cron;
select cron.unschedule('availability-reminders') where exists (select 1 from cron.job where jobname = 'availability-reminders');
select cron.schedule('availability-reminders', '0 22 * * *', $$
  select net.http_post(
    url := 'https://hjtpfnodnnssisekyfkz.supabase.co/functions/v1/availability-alerts',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-key',(select key from public.availability_cron_key where id = 1)),
    body := '{"action":"reminders"}'::jsonb
  );
$$);
