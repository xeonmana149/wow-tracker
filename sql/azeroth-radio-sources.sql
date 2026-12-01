-- Azeroth Radio: which playlist each song came from, and when it was added
-- (2026-12-01: "can you sort the radio songs list by playlists too and add
-- filters?"). Safe to run again. Run in Supabase's SQL editor.

alter table public.radio_station_tracks add column if not exists source_title text;
alter table public.radio_station_tracks add column if not exists source_url text;
alter table public.radio_station_tracks add column if not exists added_at timestamptz;
alter table public.radio_station_tracks alter column added_at set default now();

create or replace function public.radio_catalog_add(p_station uuid, p_ids bigint[]) returns integer
language plpgsql as $$
declare pos integer; tid bigint; added integer := 0;
begin
  select coalesce(max(position), -1) into pos from public.radio_station_tracks where station_id = p_station;
  foreach tid in array coalesce(p_ids, '{}') loop
    continue when exists (select 1 from public.radio_station_tracks where station_id = p_station and track_id = tid and active);
    pos := pos + 1;
    -- A song taken out and added again starts over: new date, new source.
    insert into public.radio_station_tracks (station_id, track_id, position, active, added_at) values (p_station, tid, pos, true, now())
      on conflict (station_id, track_id) do update set active = true, position = excluded.position,
        added_at = now(), source_title = null, source_url = null;
    added := added + 1;
  end loop;
  -- Shuffled stations mix new songs in among the ones still to come.
  if added > 0 and (select shuffle from public.radio_stations where id = p_station) then perform public.radio_shuffle_rest(p_station); end if;
  return added;
end $$;

-- Which playlist songs came from, for the host's list (sort and filter by
-- playlist). Only fills songs that don't have one yet, so a song keeps the
-- playlist it first came from; pasting a playlist again tags the songs of
-- it that were added before sources were kept.
create or replace function public.radio_catalog_tag(p_station uuid, p_ids bigint[], p_title text, p_url text) returns void
language sql as $$
  update public.radio_station_tracks
    set source_title = left(nullif(btrim(p_title), ''), 200), source_url = left(nullif(btrim(p_url), ''), 500)
    where station_id = p_station and active and source_title is null and track_id = any(coalesce(p_ids, '{}'))
      and nullif(btrim(p_title), '') is not null;
$$;

create or replace function public.radio_catalog(p_slug text, p_user uuid) returns jsonb
language plpgsql as $$
declare sid uuid;
begin
  sid := public.radio_station_id(p_slug);
  return coalesce((select jsonb_agg(public.radio_track_json(track_id) || jsonb_build_object('position', position,
      'source', source_title, 'sourceUrl', source_url,
      'addedAt', case when added_at is null then null else floor(extract(epoch from added_at) * 1000) end) order by position)
    from public.radio_station_tracks where station_id = sid and active), '[]'::jsonb);
end $$;

create or replace function public.radio_moderate(p_slug text, p_user uuid, p_action text, p_args jsonb) returns jsonb
language plpgsql as $$
declare sid uuid; qid bigint; n integer; pos integer; t jsonb; tid bigint; ids bigint[];
begin
  sid := public.radio_station_id(p_slug);
  perform public.radio_require_mod(sid, p_user);
  perform public.radio_rate(p_user, 'moderate', 60, interval '1 minute');
  perform public.radio_tick(sid);
  perform 1 from public.radio_station_state where station_id = sid for update;
  qid := nullif(p_args->>'queueId', '')::bigint;
  case p_action
    when 'approve' then
      update public.radio_queue set status = 'pending', decided_by = p_user, updated_at = now()
        where id = qid and station_id = sid and status = 'needs_approval';
      if not found then perform public.radio_fail('not_found', 'That request isn''t waiting for approval.'); end if;
    when 'remove' then
      update public.radio_queue set status = 'removed', decided_by = p_user, updated_at = now()
        where id = qid and station_id = sid and status in ('pending', 'needs_approval', 'suggestion');
      if not found then perform public.radio_fail('not_found', 'That request isn''t waiting any more.'); end if;
    when 'advance' then
      perform public.radio_advance(sid, clock_timestamp());
    when 'set_mode' then
      update public.radio_stations set mode = p_args->>'mode' where id = sid and p_args->>'mode' in ('requests', 'curated_only');
      if not found then perform public.radio_fail('bad_request', 'Unknown mode.'); end if;
    when 'pause_requests' then
      update public.radio_stations set requests_paused = coalesce((p_args->>'paused')::boolean, true) where id = sid;
    when 'set_skip' then
      update public.radio_stations set
        skip_min_votes = least(100, greatest(1, coalesce((p_args->>'minVotes')::int, skip_min_votes))),
        skip_ratio = least(1, greatest(0.05, coalesce((p_args->>'ratio')::numeric, skip_ratio)))
        where id = sid;
    when 'set_shuffle' then
      update public.radio_stations set shuffle = coalesce((p_args->>'shuffle')::boolean, true) where id = sid;
      if (select shuffle from public.radio_stations where id = sid) then perform public.radio_shuffle_rest(sid); end if;
    when 'catalog_add' then
      -- p_args.trackIds: radio_tracks ids the API has just upserted, in order.
      ids := array(select (x #>> '{}')::bigint from jsonb_array_elements(coalesce(p_args->'trackIds', '[]'::jsonb)) x);
      n := public.radio_catalog_add(sid, ids);
      perform public.radio_catalog_tag(sid, ids, p_args #>> '{source,title}', p_args #>> '{source,url}');
      if n = 0 and cardinality(ids) > 0 then
        perform public.radio_fail('duplicate', case when cardinality(ids) = 1 then 'That song is already in the station''s playlist.'
          else 'Those songs are already in the station''s playlist.' end);
      end if;
    when 'catalog_remove' then
      update public.radio_station_tracks set active = false where station_id = sid and track_id = (p_args->>'trackId')::bigint;
    when 'catalog_clear' then
      update public.radio_station_tracks set active = false where station_id = sid;
    else
      perform public.radio_fail('bad_request', 'Unknown action.');
  end case;
  update public.radio_station_state set queue_rev = queue_rev + 1 where station_id = sid;
  return public.radio_get_state(p_slug, p_user);
end $$;

create or replace function public.radio_import_tracks(p_slug text, p_user uuid, p_tracks jsonb, p_replace boolean) returns jsonb
language plpgsql as $$
declare sid uuid; t jsonb; tid bigint; ids bigint[] := '{}'; n integer := 0; added integer;
begin
  sid := public.radio_station_id(p_slug);
  perform public.radio_require_mod(sid, p_user);
  perform public.radio_rate(p_user, 'import', 10, interval '10 minutes');
  if jsonb_typeof(p_tracks) <> 'array' or jsonb_array_length(p_tracks) > 500 then
    perform public.radio_fail('bad_request', 'Import up to 500 songs at a time.');
  end if;
  for t in select * from jsonb_array_elements(p_tracks) loop
    tid := public.radio_upsert_track(coalesce(nullif(t->>'provider', ''), 'soundcloud'), t->>'id', t->>'title', t->>'artist',
      nullif(t->>'durationMs', '')::integer, t->>'permalink', t->>'artwork');
    ids := ids || tid;
    n := n + 1;
  end loop;
  perform public.radio_tick(sid);
  perform 1 from public.radio_station_state where station_id = sid for update;
  -- Replace: the playlist becomes this list, in this order.
  if p_replace then
    update public.radio_station_tracks set active = false where station_id = sid;
  end if;
  added := public.radio_catalog_add(sid, ids);
  -- The playlist they came from rides on each song (srcTitle / srcUrl).
  perform public.radio_catalog_tag(sid, ids, p_tracks->0->>'srcTitle', p_tracks->0->>'srcUrl');
  update public.radio_station_state set queue_rev = queue_rev + 1 where station_id = sid;
  -- imported: new to the playlist. duplicates: already on it (or listed twice).
  return jsonb_build_object('imported', added, 'duplicates', n - added, 'state', public.radio_get_state(p_slug, p_user));
end $$;

-- Only the website's server (service role) may run these.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('radio_catalog_add', 'radio_catalog_tag', 'radio_catalog', 'radio_import_tracks', 'radio_moderate') loop
    execute format('revoke all on function %s from public', f.sig);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke all on function %s from anon', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('revoke all on function %s from authenticated', f.sig); end if;
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f.sig); end if;
    execute format('alter function %s set search_path = public, pg_temp', f.sig);
  end loop;
end $$;
