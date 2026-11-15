-- Initial Supabase schema for TaxiPrix TN.
-- All monetary amounts are stored as integer millimes (1 TND = 1000 millimes).

create table public.tariffs (
  id uuid primary key default gen_random_uuid(),
  active boolean not null default false,
  currency text not null default 'TND'
    check (currency ~ '^[A-Z]{3}$'),
  last_update date not null,
  base_fare_millimes integer not null
    check (base_fare_millimes >= 0),
  step_millimes integer not null
    check (step_millimes > 0),
  step_meters integer not null
    check (step_meters > 0),
  waiting_millimes_per_step integer
    check (waiting_millimes_per_step is null or waiting_millimes_per_step >= 0),
  waiting_step_seconds integer
    check (waiting_step_seconds is null or waiting_step_seconds > 0),
  range_factor_min numeric(8, 4) not null
    check (range_factor_min > 0),
  range_factor_max numeric(8, 4) not null
    check (range_factor_max > 0),
  traffic_multipliers jsonb not null default '[]'::jsonb
    check (jsonb_typeof(traffic_multipliers) = 'array'),
  surcharges jsonb not null
    check (jsonb_typeof(surcharges) = 'object'),
  created_at timestamptz not null default now(),
  constraint tariffs_range_factors_ordered
    check (range_factor_min <= range_factor_max),
  constraint tariffs_waiting_fields_paired
    check (
      (waiting_millimes_per_step is null) =
      (waiting_step_seconds is null)
    )
);

comment on table public.tariffs is
  'Versioned fare configuration. Exactly one row can be active.';

create unique index tariffs_single_active_idx
  on public.tariffs (active)
  where active = true;

create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  origin_label text,
  dest_label text,
  origin_lat double precision not null
    check (origin_lat between 30.23 and 37.54),
  origin_lon double precision not null
    check (origin_lon between 7.49 and 11.60),
  dest_lat double precision not null
    check (dest_lat between 30.23 and 37.54),
  dest_lon double precision not null
    check (dest_lon between 7.49 and 11.60),
  distance_m numeric(12, 3) not null
    check (distance_m > 0),
  duration_s numeric(12, 3) not null
    check (duration_s >= 0),
  departure_time timestamptz,
  price_min integer not null
    check (price_min >= 0),
  price_max integer not null
    check (price_max >= price_min),
  breakdown jsonb not null
    check (jsonb_typeof(breakdown) = 'object'),
  surcharges_json jsonb not null default '[]'::jsonb
    check (jsonb_typeof(surcharges_json) = 'array'),
  warnings jsonb not null default '[]'::jsonb
    check (jsonb_typeof(warnings) = 'array'),
  route_geometry jsonb not null
    check (
      jsonb_typeof(route_geometry) = 'object'
      and route_geometry ->> 'type' = 'LineString'
      and jsonb_typeof(route_geometry -> 'coordinates') = 'array'
      and jsonb_array_length(route_geometry -> 'coordinates') >= 2
    ),
  constraint estimates_distinct_points
    check (origin_lat <> dest_lat or origin_lon <> dest_lon),
  constraint estimates_id_user_unique
    unique (id, user_id)
);

comment on table public.estimates is
  'Fare estimates. Insert is reserved to the estimate Edge Function.';

create index estimates_user_created_idx
  on public.estimates (user_id, created_at desc);

create table public.trips (
  id uuid primary key default gen_random_uuid(),
  estimate_id uuid not null,
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  actual_price_millimes integer not null
    check (actual_price_millimes > 0),
  actual_duration_s integer
    check (actual_duration_s is null or actual_duration_s > 0),
  notes text
    check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  constraint trips_estimate_owner_fk
    foreign key (estimate_id, user_id)
    references public.estimates (id, user_id)
    on delete cascade
);

comment on table public.trips is
  'Trips saved by a user with the actually paid fare.';

create index trips_estimate_idx
  on public.trips (estimate_id);

create table public.api_rate_limits (
  user_id uuid not null
    references auth.users (id) on delete cascade,
  action text not null
    check (char_length(action) between 1 and 32),
  window_start timestamptz not null,
  count integer not null default 0
    check (count >= 0),
  primary key (user_id, action, window_start)
);

comment on table public.api_rate_limits is
  'Server-only counters used by Edge Functions. No client access.';

create index api_rate_limits_user_window_idx
  on public.api_rate_limits (user_id, window_start);

alter table public.tariffs enable row level security;
alter table public.estimates enable row level security;
alter table public.trips enable row level security;
alter table public.api_rate_limits enable row level security;

create policy "Tariffs are publicly readable"
  on public.tariffs
  for select
  to anon, authenticated
  using (true);

create policy "Users read their own estimates"
  on public.estimates
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users delete their own estimates"
  on public.estimates
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users read their own trips"
  on public.trips
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users insert trips for their own estimates"
  on public.trips
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.estimates
      where estimates.id = trips.estimate_id
        and estimates.user_id = (select auth.uid())
    )
  );

create policy "Users delete their own trips"
  on public.trips
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on table public.tariffs from anon, authenticated;
revoke all on table public.estimates from anon, authenticated;
revoke all on table public.trips from anon, authenticated;
revoke all on table public.api_rate_limits from anon, authenticated;

grant select on table public.tariffs to anon, authenticated;
grant select, delete on table public.estimates to authenticated;
grant select, insert, delete on table public.trips to authenticated;

grant all on table public.tariffs to service_role;
grant all on table public.estimates to service_role;
grant all on table public.trips to service_role;
grant all on table public.api_rate_limits to service_role;
