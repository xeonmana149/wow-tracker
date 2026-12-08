-- 2026-12-08: items refreshed from Wowhead's Forever database by
-- scripts/refresh-items-wowhead.mts get source 'wowhead', so the Items page
-- can say where their stats came from. Run this once in the Supabase SQL
-- editor, then: npx tsx scripts/refresh-items-wowhead.mts --mark-source
alter table public.items drop constraint if exists items_source_check;
alter table public.items add constraint items_source_check
  check (source in ('classic_api', 'auto_new', 'manual', 'wowhead'));
