import { estimateFare, roundTripDistanceKm } from '../_shared/fare.ts'
import { ValidationError } from '../_shared/errors.ts'
import type {
  AirportSurchargeValue,
  LuggageSurchargeValue,
  NightSurchargeValue,
  Surcharges,
} from '../_shared/types.ts'
import { assertEquals, assertThrows } from './asserts.ts'
import {
  TUNIS_CARTHAGE,
  TUNIS_CENTRE,
  fixture,
  tariffsWith,
} from './helpers.ts'

const FIXED_NOW = new Date('2026-01-01T00:00:00Z')

function surchargesWith(
  override: Partial<Surcharges>,
): Surcharges {
  return { ...fixture.default_tariffs.surcharges, ...override }
}

function nightConfig(
  value: NightSurchargeValue,
  enabled = true,
  verified = true,
): Surcharges['night'] {
  return { enabled, verified, value }
}

function airportConfig(
  value: AirportSurchargeValue,
  enabled = true,
  verified = true,
): Surcharges['airport'] {
  return { enabled, verified, value }
}

function luggageConfig(
  value: LuggageSurchargeValue,
  enabled = true,
  verified = true,
): Surcharges['luggage'] {
  return { enabled, verified, value }
}

for (const goldenCase of fixture.cases) {
  Deno.test(`golden case: ${goldenCase.name}`, () => {
    const result = estimateFare(
      goldenCase.distance_m,
      goldenCase.duration_s,
      goldenCase.tariffs,
      {
        departureTime: goldenCase.departure_time,
        origin: goldenCase.origin,
        destination: goldenCase.destination,
        forceNightSurcharge: goldenCase.force_night_surcharge,
        forceAirportSurcharge: goldenCase.force_airport_surcharge,
        luggageCount: goldenCase.luggage_count,
        now: FIXED_NOW,
      },
    )

    assertEquals(
      result.price_min,
      goldenCase.expected.price_min,
      `${goldenCase.name}: price_min`,
    )
    assertEquals(
      result.price_max,
      goldenCase.expected.price_max,
      `${goldenCase.name}: price_max`,
    )
    assertEquals(
      result.breakdown,
      goldenCase.expected.breakdown,
      `${goldenCase.name}: breakdown`,
    )
    assertEquals(
      result.distance_km,
      goldenCase.expected.distance_km,
      `${goldenCase.name}: distance_km`,
    )
    assertEquals(
      result.duration_min,
      goldenCase.expected.duration_min,
      `${goldenCase.name}: duration_min`,
    )
    assertEquals(
      result.warnings,
      goldenCase.expected.warnings,
      `${goldenCase.name}: warnings`,
    )
    assertEquals(
      result.breakdown.total,
      result.breakdown.base_fare +
        result.breakdown.distance_part +
        result.breakdown.waiting_part +
        result.breakdown.surcharges.reduce(
          (total, line) => total + line.amount_millimes,
          0,
        ),
      `${goldenCase.name}: total consistency`,
    )
  })
}

Deno.test('rejects non-positive or non-finite distance', () => {
  assertThrows(
    () => estimateFare(0, 600, fixture.default_tariffs),
    ValidationError,
    'zero distance',
  )
  assertThrows(
    () => estimateFare(-1, 600, fixture.default_tariffs),
    ValidationError,
    'negative distance',
  )
  assertThrows(
    () => estimateFare(Number.NaN, 600, fixture.default_tariffs),
    ValidationError,
    'NaN distance',
  )
})

Deno.test('rejects negative or non-finite duration', () => {
  assertThrows(
    () => estimateFare(1000, -1, fixture.default_tariffs),
    ValidationError,
    'negative duration',
  )
  assertThrows(
    () => estimateFare(1000, Number.POSITIVE_INFINITY, fixture.default_tariffs),
    ValidationError,
    'infinite duration',
  )
})

Deno.test('rejects invalid luggage counts', () => {
  assertThrows(
    () =>
      estimateFare(1000, 600, fixture.default_tariffs, { luggageCount: 1.5 }),
    ValidationError,
    'fractional luggage',
  )
  assertThrows(
    () =>
      estimateFare(1000, 600, fixture.default_tariffs, { luggageCount: -2 }),
    ValidationError,
    'negative luggage',
  )
})

Deno.test('rounds the distance part half up', () => {
  const tariffs = tariffsWith({
    base_fare_millimes: 0,
    step_meters: 2,
    step_millimes: 1,
    range_factor_min: 1,
    range_factor_max: 1,
  })
  const result = estimateFare(3, 600, tariffs, { now: FIXED_NOW })
  assertEquals(result.breakdown.distance_part, 2, '3 m / 2 m = 1.5 steps')
  assertEquals(result.breakdown.total, 2)
})

Deno.test('rounds price range half up', () => {
  const tariffs = tariffsWith({
    base_fare_millimes: 5,
    step_meters: 79,
    step_millimes: 1,
    range_factor_min: 1,
    range_factor_max: 1.5,
  })
  const result = estimateFare(1e-7, 600, tariffs, { now: FIXED_NOW })
  assertEquals(result.breakdown.total, 5)
  assertEquals(result.price_min, 5)
  assertEquals(result.price_max, 8, '7.5 rounds half up to 8')
})

Deno.test('rounds distance in kilometres to three decimals', () => {
  const result = estimateFare(1234.5678, 600, fixture.default_tariffs, {
    now: FIXED_NOW,
  })
  assertEquals(result.distance_km, 1.235)
  assertEquals(roundTripDistanceKm(1e-7), 0)
  assertEquals(roundTripDistanceKm(123456.7), 123.457)
})

Deno.test('handles scientific notation for very small distances', () => {
  const result = estimateFare(1e-7, 600, fixture.default_tariffs, {
    now: FIXED_NOW,
  })
  assertEquals(result.breakdown.distance_part, 0)
  assertEquals(result.distance_km, 0)
  assertEquals(result.breakdown.total, 900)
})

Deno.test('rounds off-peak duration to hundredths half even', () => {
  const half = estimateFare(1000, 7.5, fixture.default_tariffs, {
    now: FIXED_NOW,
  })
  assertEquals(half.duration_min, 0.12, '0.125 rounds down to 0.12')
  const up = estimateFare(1000, 22.5, fixture.default_tariffs, {
    now: FIXED_NOW,
  })
  assertEquals(up.duration_min, 0.38, '0.375 rounds up to 0.38')
})

Deno.test('applies traffic using Tunis local time when no departure', () => {
  const peak = estimateFare(1000, 600, fixture.default_tariffs, {
    now: new Date('2026-11-16T07:00:00Z'),
  })
  assertEquals(peak.duration_min, 14)
  assertEquals(peak.adjusted_duration_s, 840)
  assertEquals(
    peak.warnings[peak.warnings.length - 1],
    "Le trafic en temps réel n'est pas disponible via OpenRouteService. " +
      'La durée estimée a été majorée de 40 % (07:00-09:00).',
  )

  const offPeak = estimateFare(1000, 600, fixture.default_tariffs, {
    now: new Date('2026-11-16T20:00:00Z'),
  })
  assertEquals(offPeak.duration_min, 10)
  assertEquals(offPeak.adjusted_duration_s, 600)
})

Deno.test('computes the traffic increase percent', () => {
  const tariffs = tariffsWith({
    traffic_multipliers: [
      { start: '12:00:00', end: '13:00:00', multiplier: 1.25 },
    ],
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:30:00',
  })
  assertEquals(result.adjusted_duration_s, 750)
  assertEquals(result.duration_min, 12.5)
  assertEquals(
    result.warnings[result.warnings.length - 1],
    "Le trafic en temps réel n'est pas disponible via OpenRouteService. " +
      'La durée estimée a été majorée de 25 % (12:00-13:00).',
  )
})

Deno.test('force false disables automatic night surcharge', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      night: nightConfig({ percentage: 10, start: '22:00', end: '05:00' }),
    }),
  })
  const detected = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T23:00:00',
  })
  assertEquals(detected.breakdown.surcharges.length, 1)

  const forcedOff = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T23:00:00',
    forceNightSurcharge: false,
  })
  assertEquals(forcedOff.breakdown.surcharges, [])
})

Deno.test('night surcharge enabled without a value warns when forced', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      night: nightConfig(
        { percentage: null, start: null, end: null },
        true,
        true,
      ),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T23:00:00',
    forceNightSurcharge: true,
  })
  assertEquals(result.breakdown.surcharges, [])
  assertEquals(result.warnings.includes(
    "Supplément de nuit non configuré : aucun montant n'a été appliqué.",
  ), true)
})

Deno.test('night surcharge disabled and detected stays silent', () => {
  const result = estimateFare(1000, 600, fixture.default_tariffs, {
    departureTime: '2026-11-16T23:00:00',
  })
  assertEquals(result.breakdown.surcharges, [])
  assertEquals(
    result.warnings.some((warning) => warning.includes('Supplément de nuit')),
    false,
  )
})

Deno.test('unverified night surcharge adds a warning', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      night: nightConfig(
        { percentage: 10, start: '22:00', end: '05:00' },
        true,
        false,
      ),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T23:00:00',
  })
  assertEquals(result.breakdown.surcharges, [
    {
      label: 'Supplément de nuit (22:00-05:00)',
      amount_millimes: 150,
    },
  ])
  assertEquals(
    result.warnings.includes(
      'Supplément non vérifié : Supplément de nuit (22:00-05:00).',
    ),
    true,
  )
})

Deno.test('disabled airport surcharge is not applied inside a zone', () => {
  const result = estimateFare(1000, 600, fixture.default_tariffs, {
    departureTime: '2026-11-16T12:00:00',
    origin: TUNIS_CARTHAGE,
    destination: TUNIS_CENTRE,
  })
  assertEquals(result.breakdown.surcharges, [])
  assertEquals(
    result.warnings.some((warning) => warning.includes('aéroport')),
    false,
  )
})

Deno.test('forced airport surcharge without zone uses the generic label', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      airport: airportConfig({ amount_millimes: 500, zones: [] }),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    forceAirportSurcharge: true,
  })
  assertEquals(result.breakdown.surcharges, [
    { label: 'Supplément aéroport', amount_millimes: 500 },
  ])
})

Deno.test('airport surcharge respects the zone radius', () => {
  const zone = {
    name: 'Test',
    lat: 36.8065,
    lon: 10.1815,
    radius_m: 1000,
  }
  const enabled = tariffsWith({
    surcharges: surchargesWith({
      airport: airportConfig({ amount_millimes: 500, zones: [zone] }),
    }),
  })

  const inside = estimateFare(1000, 600, enabled, {
    departureTime: '2026-11-16T12:00:00',
    origin: { lat: 36.8065, lon: 10.1815 },
  })
  assertEquals(inside.breakdown.surcharges, [
    { label: 'Supplément aéroport (Test)', amount_millimes: 500 },
  ])

  const outside = estimateFare(1000, 600, enabled, {
    departureTime: '2026-11-16T12:00:00',
    origin: { lat: 36.8165, lon: 10.1815 },
  })
  assertEquals(outside.breakdown.surcharges, [])
})

Deno.test('airport zone at the exact centre is inside its radius', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      airport: airportConfig({
        amount_millimes: 500,
        zones: [{ name: 'Centre', lat: 36.8, lon: 10.2, radius_m: 1 }],
      }),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    origin: { lat: 36.8, lon: 10.2 },
  })
  assertEquals(result.breakdown.surcharges.length, 1)
})

Deno.test('official airport supplement only applies when departing from a zone', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      airport: airportConfig({
        amount_millimes: 4500,
        zones: [
          {
            name: 'Tunis-Carthage',
            lat: 36.851,
            lon: 10.2272,
            radius_m: 3000,
          },
        ],
      }),
    }),
  })

  const fromAirport = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    origin: TUNIS_CARTHAGE,
    destination: TUNIS_CENTRE,
  })
  assertEquals(fromAirport.breakdown.surcharges, [
    { label: 'Supplément aéroport (Tunis-Carthage)', amount_millimes: 4500 },
  ])

  const toAirport = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    origin: TUNIS_CENTRE,
    destination: TUNIS_CARTHAGE,
  })
  assertEquals(toAirport.breakdown.surcharges, [])
})

Deno.test('official night supplement is 50 percent from 21:00 to 05:00', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      night: nightConfig({ percentage: 50, start: '21:00', end: '05:00' }),
    }),
  })
  const expected = [
    { label: 'Supplément de nuit (21:00-05:00)', amount_millimes: 2800 },
  ]

  const atStart = estimateFare(7900, 600, tariffs, {
    departureTime: '2026-11-16T21:00:00',
  })
  assertEquals(atStart.breakdown.total, 8400, '5600 + 50 % = 8400')
  assertEquals(atStart.breakdown.surcharges, expected)

  const beforeStart = estimateFare(7900, 600, tariffs, {
    departureTime: '2026-11-16T20:59:00',
  })
  assertEquals(beforeStart.breakdown.surcharges, [])

  const beforeEnd = estimateFare(7900, 600, tariffs, {
    departureTime: '2026-11-16T04:59:00',
  })
  assertEquals(beforeEnd.breakdown.surcharges, expected)

  const atEnd = estimateFare(7900, 600, tariffs, {
    departureTime: '2026-11-16T05:00:00',
  })
  assertEquals(atEnd.breakdown.surcharges, [])
})

Deno.test('official luggage supplement charges 1000 millimes per item', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      luggage: luggageConfig({ amount_per_bag_millimes: 1000 }),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    luggageCount: 2,
  })
  assertEquals(result.breakdown.surcharges, [
    { label: 'Supplément bagages (2 bagages)', amount_millimes: 2000 },
  ])
})

Deno.test('formats luggage labels in singular and plural', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      luggage: luggageConfig({ amount_per_bag_millimes: 250 }),
    }),
  })
  const singular = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    luggageCount: 1,
  })
  assertEquals(singular.breakdown.surcharges, [
    { label: 'Supplément bagages (1 bagage)', amount_millimes: 250 },
  ])

  const plural = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    luggageCount: 3,
  })
  assertEquals(plural.breakdown.surcharges, [
    { label: 'Supplément bagages (3 bagages)', amount_millimes: 750 },
  ])
})

Deno.test('configured luggage amount without bags adds nothing', () => {
  const tariffs = tariffsWith({
    surcharges: surchargesWith({
      luggage: luggageConfig({ amount_per_bag_millimes: 250 }),
    }),
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
    luggageCount: 0,
  })
  assertEquals(result.breakdown.surcharges, [])
  assertEquals(
    result.warnings.some((warning) => warning.includes('bagages')),
    false,
  )
})

Deno.test('configured waiting tariff removes the waiting warning', () => {
  const tariffs = tariffsWith({
    waiting_millimes_per_step: 5,
    waiting_step_seconds: 60,
  })
  const result = estimateFare(1000, 600, tariffs, {
    departureTime: '2026-11-16T12:00:00',
  })
  assertEquals(result.breakdown.waiting_part, 0)
  assertEquals(
    result.warnings.some((warning) => warning.includes("Tarif d'attente")),
    false,
  )
})

Deno.test('long distances keep a coherent price range', () => {
  const result = estimateFare(500_000, 36_000, fixture.default_tariffs, {
    departureTime: '2026-11-16T12:00:00',
  })
  assertEquals(result.price_min >= result.breakdown.total, true)
  assertEquals(result.price_max > result.price_min, true)
  assertEquals(result.breakdown.distance_part > 0, true)
  assertEquals(Number.isInteger(result.price_min), true)
  assertEquals(Number.isInteger(result.price_max), true)
})
