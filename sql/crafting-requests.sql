-- Crafting requests (2026-12-23, from the site review): one player asks
-- another to craft something, and both follow it from asked to delivered
-- on /requests.
--
-- Row level security is on with no policies, so only the site's server
-- (service role, app/api/requests) can read or write it - never a browser.
-- Adds one table and changes nothing else. Safe to run again. Run in
-- Supabase's SQL editor.

create table if not exists public.crafting_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  requester_character text,
  -- null = anyone who knows the recipe
  crafter_id uuid references auth.users(id) on delete cascade,
  crafter_character text,
  recipe_id integer not null,
  -- how many times to craft it
  times integer not null default 1 check (times between 1 and 100),
  -- the materials the requester brings (item ids); the crafter has the rest
  brings integer[] not null default '{}',
  tip_copper bigint not null default 0 check (tip_copper between 0 and 100000000),
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'accepted', 'ready', 'delivered', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz,
  check (crafter_id is distinct from requester_id)
);

create index if not exists crafting_requests_requester on public.crafting_requests (requester_id, updated_at desc);
create index if not exists crafting_requests_crafter on public.crafting_requests (crafter_id, updated_at desc);

alter table public.crafting_requests enable row level security;
