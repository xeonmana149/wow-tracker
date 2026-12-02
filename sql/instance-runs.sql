-- Dungeon and raid runs from the combat log (2026-12-03, "track a full
-- damage done, healing, tanking breakdown and post it to website after each
-- dungeon raid"). The tray app (combatlog.js) reads /combatlog files, cuts
-- them into runs and posts finished ones to /api/runs. One row per run;
-- `data` holds the group's numbers, bosses and deaths (shape: lib/runs.ts).
--
-- Public, like Warcraft Logs: anyone can read runs. Only /api/runs
-- (service role) writes them.

create table if not exists public.instance_runs (
  id uuid primary key default gen_random_uuid(),
  run_key text not null unique,
  user_id uuid not null,
  character_id uuid not null references public.characters(id) on delete cascade,
  instance text not null,
  instance_id integer,
  difficulty integer,
  kind text not null default 'dungeon',
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_s integer not null,
  kills integer not null default 0,
  bosses_killed integer not null default 0,
  deaths integer not null default 0,
  group_size integer not null default 1,
  data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists instance_runs_character_idx
  on public.instance_runs (character_id, started_at desc);
create index if not exists instance_runs_instance_idx
  on public.instance_runs (instance, duration_s);

alter table public.instance_runs enable row level security;

drop policy if exists "Runs are viewable by everyone" on public.instance_runs;
create policy "Runs are viewable by everyone"
  on public.instance_runs for select
  using (true);
