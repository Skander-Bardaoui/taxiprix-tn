-- Server-side helpers used by Edge Functions and the history screen.

create or replace function public.consume_rate_limit(
  p_user_id uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window_start timestamptz;
  v_count integer;
begin
  if p_limit <= 0 or p_window_seconds <= 0 then
    raise exception 'invalid rate limit configuration'
      using errcode = '22023';
  end if;

  v_window_start := to_timestamp(
    floor(extract(epoch from clock_timestamp()) / p_window_seconds)
    * p_window_seconds
  );

  insert into public.api_rate_limits (
    user_id,
    action,
    window_start,
    count
  )
  values (
    p_user_id,
    p_action,
    v_window_start,
    1
  )
  on conflict (user_id, action, window_start)
  do update
    set count = public.api_rate_limits.count + 1
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;

comment on function public.consume_rate_limit(uuid, text, integer, integer) is
  'Atomically increments a per-user rate-limit window and returns whether the call is allowed.';

revoke all on function public.consume_rate_limit(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer)
  to service_role;

create or replace function public.get_user_history_stats()
returns table (
  estimates_count bigint,
  trips_count bigint,
  average_actual_price numeric,
  total_distance_m numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    count(estimates.id) as estimates_count,
    count(trips.id) as trips_count,
    avg(trips.actual_price_millimes)::numeric as average_actual_price,
    coalesce(sum(estimates.distance_m), 0)::numeric as total_distance_m
  from public.estimates
  left join public.trips
    on trips.estimate_id = estimates.id
   and trips.user_id = estimates.user_id
  where estimates.user_id = auth.uid();
$$;

comment on function public.get_user_history_stats() is
  'Aggregates the authenticated user history. RLS applies through security invoker.';

revoke all on function public.get_user_history_stats() from public, anon;
grant execute on function public.get_user_history_stats() to authenticated;
