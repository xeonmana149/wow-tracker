-- Named gear loadouts per character (2026-12-10, "make the pre-bis like
-- loadouts I can make ... add like a save as pre-bis or bis, allow a name
-- to be set"). A loadout is a saved list of items by slot, marked Pre-BiS
-- or BiS. The character's Pre-BiS card (character_prebis) stays the list
-- in use; loading a loadout copies its items there, and the current list
-- can be saved as one. Raiders' gear on the Raids board saves straight to
-- a new loadout. Code: lib/loadouts.ts.
--
-- Public to read, like the Pre-BiS list. Only a character's owner writes.
-- Safe to run again. Run in Supabase's SQL editor.

create table if not exists public.gear_loadouts (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'prebis' check (kind in ('prebis', 'bis')),
  -- [{ "slot": "Head", "id": 22267, "name": "...", "icon": "inv_helmet_62", "quality": "epic" }, ...]
  items jsonb not null default '[]'::jsonb,
  -- where it came from, e.g. "Perfect Balance on Onyxia (Warcraft Logs)"
  source text,
  -- the loadout last loaded into the Pre-BiS list
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists gear_loadouts_character_idx
  on public.gear_loadouts (character_id, created_at);

alter table public.gear_loadouts enable row level security;

drop policy if exists "Loadouts are viewable by everyone" on public.gear_loadouts;
create policy "Loadouts are viewable by everyone"
  on public.gear_loadouts for select
  using (true);

drop policy if exists "Owners add loadouts" on public.gear_loadouts;
create policy "Owners add loadouts"
  on public.gear_loadouts for insert
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.characters c where c.id = character_id and c.user_id = auth.uid())
  );

drop policy if exists "Owners change loadouts" on public.gear_loadouts;
create policy "Owners change loadouts"
  on public.gear_loadouts for update
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (select 1 from public.characters c where c.id = character_id and c.user_id = auth.uid())
  );

drop policy if exists "Owners delete loadouts" on public.gear_loadouts;
create policy "Owners delete loadouts"
  on public.gear_loadouts for delete
  using (auth.uid() = user_id);
