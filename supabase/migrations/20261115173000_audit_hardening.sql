-- Hardening found during the migration audit.

-- Public clients only need the active fare configuration.
drop policy "Tariffs are publicly readable" on public.tariffs;

create policy "Active tariffs are publicly readable"
  on public.tariffs
  for select
  to anon, authenticated
  using (active = true);

-- Bound the stored route geometry so a hostile upstream response cannot
-- inflate the history payload.
alter table public.estimates
  add constraint estimates_route_geometry_max_points
  check (jsonb_array_length(route_geometry -> 'coordinates') <= 20000);

-- Keep the rate-limit table bounded. The primary key prefix
-- (user_id, action, window_start) serves this delete.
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

  delete from public.api_rate_limits
  where user_id = p_user_id
    and action = p_action
    and window_start < clock_timestamp() - interval '1 day';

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
  'Atomically increments a per-user rate-limit window, prunes day-old rows and returns whether the call is allowed.';

revoke all on function public.consume_rate_limit(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_rate_limit(uuid, text, integer, integer)
  to service_role;
