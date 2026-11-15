-- Active fare configuration copied from backend/config/tariffs.json.
-- Only values already present in the legacy configuration are seeded.
-- Surcharges stay disabled, unverified and without amounts.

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
      "enabled": false,
      "verified": false,
      "value": {"percentage": null, "start": null, "end": null}
    },
    "airport": {
      "enabled": false,
      "verified": false,
      "value": {
        "amount_millimes": null,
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
      "enabled": false,
      "verified": false,
      "value": {"amount_per_bag_millimes": null}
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
