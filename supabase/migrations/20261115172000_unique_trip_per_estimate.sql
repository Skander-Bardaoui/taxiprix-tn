-- One actual-price record per estimate keeps history and statistics consistent.

create unique index trips_estimate_unique_idx
  on public.trips (estimate_id);

comment on index public.trips_estimate_unique_idx is
  'Guarantees a single saved trip for each estimate.';
