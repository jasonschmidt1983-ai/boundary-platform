-- Score alerts for the Blind Cricket Live Scorecard (applied 2026-11-30 via the Supabase connection).
-- Used only by the score-push Edge Function (service role). No Boundary accounts involved.
create table if not exists public.score_games (
  code text primary key check (code ~ '^[A-Z0-9]{5}$'),
  token_hash text not null, title text,
  sent_count int not null default 0, last_sent_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.score_followers (
  id uuid primary key default gen_random_uuid(),
  code text not null references public.score_games(code) on delete cascade,
  endpoint text not null, p256dh text not null, auth text not null,
  level text not null default 'over' check (level in ('over','key','result')),
  created_at timestamptz not null default now(),
  unique (code, endpoint)
);
create index if not exists score_followers_code_idx on public.score_followers(code);
alter table public.score_games enable row level security;
alter table public.score_followers enable row level security;
revoke all on public.score_games, public.score_followers from anon, authenticated;
