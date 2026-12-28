-- Riding badges (2026-12-28): lets the achievements table hold "riding_75"
-- (In the Saddle) and "riding_150" (Epic Rider). Keeps every kind it already
-- allows; no rows are read or changed. Safe to run more than once.
do $$
declare d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint
    where conrelid = 'public.achievements'::regclass and conname = 'achievements_kind_check';
  if d is null or d like '%riding_150%' then return; end if;
  alter table public.achievements drop constraint achievements_kind_check;
  execute 'alter table public.achievements add constraint achievements_kind_check check (('
    || substring(d from '^CHECK \((.*)\)$') || ') or kind in (''riding_75'', ''riding_150''))';
end $$;
