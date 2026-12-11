-- Warcraft Logs links (2026-12-11, "what can we do to work around all the
-- problems?"): real parses for our raid runs need the kill's Warcraft Logs
-- report, and Warcraft Logs' searches only list some reports.
--
--   instance_runs.wcl_report  the report someone pasted on a raid run
--   profiles.wcl_user_id      the Warcraft Logs account a site user linked,
--   profiles.wcl_user_name    so their uploads are checked for our kills
--
-- Both are written by the site's server (app/api/wcl/*), never directly
-- from the browser. Safe to run again. Run in Supabase's SQL editor.

alter table public.instance_runs add column if not exists wcl_report text;
alter table public.profiles add column if not exists wcl_user_id integer;
alter table public.profiles add column if not exists wcl_user_name text;
