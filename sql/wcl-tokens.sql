-- Warcraft Logs sign-ins (2026-12-11, "thats not really linking if I have
-- to paste a warcraft log report every time"): the "Connect Warcraft Logs"
-- button on the account page signs in on Warcraft Logs, and the login it
-- hands back is kept here so the site can check that person's uploads
-- (private ones included) for our raid kills.
--
-- Row level security is on with no policies, so only the site's server
-- (service role) can read or write it - never a browser. Disconnecting on
-- the account page deletes the row. Safe to run again. Run in Supabase's
-- SQL editor.

create table if not exists public.wcl_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  wcl_user_id integer not null,
  wcl_user_name text,
  access_token text not null,
  refresh_token text,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.wcl_tokens enable row level security;
