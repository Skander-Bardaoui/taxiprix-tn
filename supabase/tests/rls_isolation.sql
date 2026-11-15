-- Run with: npx supabase db query --remote --yes --file supabase/tests/rls_isolation.sql
-- or supabase test db against a local stack. The whole script runs in a
-- transaction and rolls back.
begin;

create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select extensions.plan(18);

insert into auth.users (
  id,
  instance_id,
  aud,
  role,
  is_anonymous,
  created_at,
  updated_at
)
values
  (
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    true,
    now(),
    now()
  ),
  (
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    true,
    now(),
    now()
  );

insert into public.estimates (
  id,
  user_id,
  origin_label,
  dest_label,
  origin_lat,
  origin_lon,
  dest_lat,
  dest_lon,
  distance_m,
  duration_s,
  price_min,
  price_max,
  breakdown,
  surcharges_json,
  warnings,
  route_geometry
)
values
  (
    'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    'Tunis Centre',
    'Aéroport Tunis-Carthage',
    36.8065,
    10.1815,
    36.8510,
    10.2272,
    9000,
    1200,
    6254,
    7505,
    '{"base_fare":900,"distance_part":5354,"waiting_part":0,"surcharges":[],"total":6254}'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '{"type":"LineString","coordinates":[[10.1815,36.8065],[10.2272,36.8510]]}'::jsonb
  ),
  (
    'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'La Marsa',
    'Tunis Centre',
    36.8782,
    10.3247,
    36.8065,
    10.1815,
    15000,
    1800,
    9894,
    11873,
    '{"base_fare":900,"distance_part":8994,"waiting_part":0,"surcharges":[],"total":9894}'::jsonb,
    '[]'::jsonb,
    '[]'::jsonb,
    '{"type":"LineString","coordinates":[[10.3247,36.8782],[10.1815,36.8065]]}'::jsonb
  );

insert into public.trips (
  id,
  estimate_id,
  user_id,
  actual_price_millimes,
  actual_duration_s,
  notes
)
values (
  'bbbbbbbb-3333-4333-8333-bbbbbbbbbbbb',
  'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  10500,
  1900,
  'Trajet B'
);

insert into public.tariffs (
  id,
  active,
  last_update,
  base_fare_millimes,
  step_millimes,
  step_meters,
  range_factor_min,
  range_factor_max,
  surcharges
)
values (
  '00000000-0000-4000-8000-000000000002',
  false,
  '2021-01-01',
  500,
  30,
  100,
  1.0,
  1.2,
  '{}'::jsonb
);

set local role authenticated;
set local request.jwt.claims =
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

select extensions.is(
  (select count(*) from public.tariffs),
  1::bigint,
  'A can read the public active tariffs'
);

select extensions.is(
  (select count(*) from public.tariffs where active = false),
  0::bigint,
  'A cannot read inactive tariffs'
);

select extensions.is(
  (select count(*) from public.estimates),
  1::bigint,
  'A sees exactly their own estimate'
);

select extensions.is(
  (
    select count(*)
    from public.estimates
    where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  ),
  0::bigint,
  'A cannot see B estimates'
);

with deleted as (
  delete from public.estimates
  where id = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb'
  returning 1
)
select extensions.is(
  (select count(*) from deleted),
  0::bigint,
  'A cannot delete B estimates'
);

reset role;
select extensions.is(
  (
    select count(*)
    from public.estimates
    where id = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb'
  ),
  1::bigint,
  'B estimate still exists after A delete attempt'
);
set local role authenticated;
set local request.jwt.claims =
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}';

select extensions.throws_ok(
  $$update public.estimates
    set price_min = 1
    where id = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb'$$,
  '42501',
  null,
  'A cannot update B estimates'
);

select extensions.throws_ok(
  $$insert into public.estimates (
      user_id, origin_lat, origin_lon, dest_lat, dest_lon,
      distance_m, duration_s, price_min, price_max,
      breakdown, route_geometry
    ) values (
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 36.8, 10.1, 36.9, 10.2,
      1000, 60, 100, 120,
      '{}'::jsonb,
      '{"type":"LineString","coordinates":[[10.1,36.8],[10.2,36.9]]}'::jsonb
    )$$,
  '42501',
  null,
  'A cannot insert an estimate directly'
);

select extensions.throws_ok(
  $$insert into public.tariffs (
      active, last_update, base_fare_millimes, step_millimes,
      step_meters, range_factor_min, range_factor_max, surcharges
    ) values (
      false, '2026-01-01', 1, 1, 1, 1, 1, '{}'::jsonb
    )$$,
  '42501',
  null,
  'A cannot write tariffs'
);

select extensions.is(
  (select count(*) from public.trips),
  0::bigint,
  'A cannot see B trips'
);

with deleted as (
  delete from public.trips
  where id = 'bbbbbbbb-3333-4333-8333-bbbbbbbbbbbb'
  returning 1
)
select extensions.is(
  (select count(*) from deleted),
  0::bigint,
  'A cannot delete B trips'
);

select extensions.throws_ok(
  $$insert into public.trips (
      estimate_id, user_id, actual_price_millimes
    ) values (
      'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      9000
    )$$,
  '42501',
  null,
  'A cannot attach a trip to B estimate'
);

select extensions.lives_ok(
  $$insert into public.trips (
      estimate_id,
      actual_price_millimes,
      actual_duration_s,
      notes
    ) values (
      'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
      6300,
      1750,
      'Trajet A'
    )$$,
  'A can save a trip for their own estimate'
);

select extensions.throws_ok(
  $$insert into public.trips (
      estimate_id,
      actual_price_millimes
    ) values (
      'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
      6400
    )$$,
  '23505',
  null,
  'A cannot save two trips for the same estimate'
);

select extensions.is(
  (select count(*) from public.trips),
  1::bigint,
  'A sees only their own trip'
);

select extensions.throws_ok(
  'select * from public.api_rate_limits',
  '42501',
  null,
  'A cannot read rate-limit counters'
);

select extensions.throws_ok(
  $$select public.consume_rate_limit(
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'geocode',
      10,
      60
    )$$,
  '42501',
  null,
  'A cannot execute the rate-limit function'
);

select extensions.is(
  (
    select row(
      estimates_count,
      trips_count
    )::text
    from public.get_user_history_stats()
  ),
  row(1::bigint, 1::bigint)::text,
  'A history stats include only their rows'
);

reset role;
select * from extensions.finish(true);
rollback;
