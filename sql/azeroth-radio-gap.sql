-- Azeroth Radio: a 6-second gap before each song so every listener starts it
-- together from its first second. Safe to run again. Run in Supabase's SQL editor.

create or replace function public.radio_gap_ms() returns integer
  language sql immutable as $$ select 6000 $$;

create or replace function public.radio_advance(p_station uuid, p_start timestamptz) returns void
language plpgsql as $$
declare s public.radio_station_state; nx record;
begin
  select * into s from public.radio_station_state where station_id = p_station;
  if s.queue_id is not null then
    update public.radio_queue set status = 'played', updated_at = now() where id = s.queue_id and status = 'playing';
  end if;
  select * into nx from public.radio_pick_next(p_station, s.curated_position, s.track_id);
  if nx.queue_id is not null then
    update public.radio_queue set status = 'playing', updated_at = now() where id = nx.queue_id;
  end if;
  update public.radio_station_state set
    track_id = nx.track_id,
    queue_id = nx.queue_id,
    requested_by = nx.requested_by,
    curated_position = coalesce(nx.curated_position, s.curated_position),
    instance_id = gen_random_uuid(),
    started_at = p_start + make_interval(secs => public.radio_gap_ms() / 1000.0),
    duration_ms = (select duration_ms from public.radio_tracks where id = nx.track_id),
    queue_rev = s.queue_rev + 1,
    updated_at = now()
  where station_id = p_station;
  delete from public.radio_skip_votes where station_id = p_station and instance_id = s.instance_id;
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('radio_gap_ms', 'radio_advance') loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f.sig); end if;
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;
