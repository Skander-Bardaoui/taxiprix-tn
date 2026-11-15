-- Active fare configuration sourced from the audited production tariff.
-- Supplement values follow the 14 December 2022 ministerial decision
-- (Ministry of Transport, in force on 15 December 2022):
--   night: +50 % on the meter amount for any trip between 21:00 and 05:00;
--   airport: +4500 millimes on the meter amount for trips departing from the
--     individual taxi station of an airport, never for trips arriving there;
--   luggage: 1000 millimes per bulky item (over 45 cm in one dimension and
--     over 10 kg). The app asks for the number of such items.
-- The base distance rate stays at 47 millimes per 79 metres, as audited in
-- the active production tariff.

insert into public.tariffs (
  id,
  active,
  currency,
  last_update,
  base_fare_millimes,
  step_millimes,
  step_meters,
  waiting_millimes_per_step,
  waiting_step_seconds,
  range_factor_min,
  range_factor_max,
  traffic_multipliers,
  surcharges
)
values (
  '00000000-0000-4000-8000-000000000001',
  true,
  'TND',
  '2022-12-15',
  900,
  47,
  79,
  null,
  null,
  1.0,
  1.2,
  $traffic$[
    {"start": "07:00", "end": "09:00", "multiplier": 1.4},
    {"start": "16:30", "end": "19:00", "multiplier": 1.4}
  ]$traffic$::jsonb,
  $surcharges${
    "night": {
      "enabled": true,
      "verified": true,
      "value": {"percentage": 50, "start": "21:00", "end": "05:00"}
    },
    "airport": {
      "enabled": true,
      "verified": true,
      "value": {
        "amount_millimes": 4500,
        "zones": [
          {"name": "Tunis-Carthage", "lat": 36.8510, "lon": 10.2272, "radius_m": 3000},
          {"name": "Monastir Habib Bourguiba", "lat": 35.7581, "lon": 10.7547, "radius_m": 3000},
          {"name": "Djerba-Zarzis", "lat": 33.8750, "lon": 10.7755, "radius_m": 3000},
          {"name": "Sfax-Thyna", "lat": 34.7179, "lon": 10.6909, "radius_m": 3000},
          {"name": "Enfidha-Hammamet", "lat": 36.0758, "lon": 10.4386, "radius_m": 3000}
        ]
      }
    },
    "luggage": {
      "enabled": true,
      "verified": true,
      "value": {"amount_per_bag_millimes": 1000}
    }
  }$surcharges$::jsonb
)
on conflict (id) do update
set
  active = excluded.active,
  currency = excluded.currency,
  last_update = excluded.last_update,
  base_fare_millimes = excluded.base_fare_millimes,
  step_millimes = excluded.step_millimes,
  step_meters = excluded.step_meters,
  waiting_millimes_per_step = excluded.waiting_millimes_per_step,
  waiting_step_seconds = excluded.waiting_step_seconds,
  range_factor_min = excluded.range_factor_min,
  range_factor_max = excluded.range_factor_max,
  traffic_multipliers = excluded.traffic_multipliers,
  surcharges = excluded.surcharges;
