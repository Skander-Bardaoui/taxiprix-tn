import {
  ConfigurationError,
  UpstreamInvalidResponseError,
  ValidationError,
} from '../_shared/errors.ts'
import {
  MAX_LABEL_LENGTH,
  parseEstimateRequest,
  parseGeocodeQuery,
  parseGeocodeRequest,
  parseGeocodeResults,
  parseTariffs,
  validateCoordinates,
} from '../_shared/validation.ts'
import { assertEquals, assertThrows } from './asserts.ts'
import { fixture } from './helpers.ts'

const MINIMAL_BODY = {
  origin: { lat: 36.8065, lon: 10.1815 },
  destination: { lat: 36.851, lon: 10.2272 },
}

Deno.test('accepts a minimal estimate body with defaults', () => {
  assertEquals(parseEstimateRequest(MINIMAL_BODY), {
    origin: { lat: 36.8065, lon: 10.1815 },
    destination: { lat: 36.851, lon: 10.2272 },
    departure_time: null,
    force_night: null,
    force_airport: null,
    luggage_count: 0,
    origin_label: null,
    dest_label: null,
  })
})

Deno.test('accepts a complete estimate body', () => {
  const parsed = parseEstimateRequest({
    ...MINIMAL_BODY,
    departure_time: ' 2026-11-16T23:00:00 ',
    force_night: true,
    force_airport: false,
    luggage_count: 2,
    origin_label: '  Tunis Centre ',
    dest_label: 'Aéroport Tunis-Carthage',
  })
  assertEquals(parsed.departure_time, '2026-11-16T23:00:00')
  assertEquals(parsed.force_night, true)
  assertEquals(parsed.force_airport, false)
  assertEquals(parsed.luggage_count, 2)
  assertEquals(parsed.origin_label, 'Tunis Centre')
  assertEquals(parsed.dest_label, 'Aéroport Tunis-Carthage')
})

Deno.test('rejects unknown or malformed estimate bodies', () => {
  assertThrows(() => parseEstimateRequest(null), ValidationError)
  assertThrows(() => parseEstimateRequest([]), ValidationError)
  assertThrows(
    () => parseEstimateRequest({ ...MINIMAL_BODY, extra: 1 }),
    ValidationError,
  )
  assertThrows(
    () => parseEstimateRequest({ origin: MINIMAL_BODY.origin }),
    ValidationError,
  )
  assertThrows(
    () =>
      parseEstimateRequest({
        origin: MINIMAL_BODY.origin,
        destination: MINIMAL_BODY.origin,
      }),
    ValidationError,
  )
})

Deno.test('rejects coordinates outside Tunisia', () => {
  assertThrows(
    () => validateCoordinates({ lat: 48.8566, lon: 2.3522 }, 'origin'),
    ValidationError,
  )
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        destination: { lat: 36.851, lon: 20 },
      }),
    ValidationError,
  )
  assertThrows(
    () => validateCoordinates({ lat: 'north', lon: 10 }, 'origin'),
    ValidationError,
  )
})

Deno.test('rejects invalid departure times', () => {
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        departure_time: 'demain matin',
      }),
    ValidationError,
  )
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        departure_time: 20261116,
      }),
    ValidationError,
  )
})

Deno.test('validates luggage count bounds', () => {
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        luggage_count: 21,
      }),
    ValidationError,
  )
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        luggage_count: 1.5,
      }),
    ValidationError,
  )
})

Deno.test('validates optional labels', () => {
  assertThrows(
    () =>
      parseEstimateRequest({
        ...MINIMAL_BODY,
        origin_label: 'x'.repeat(MAX_LABEL_LENGTH + 1),
      }),
    ValidationError,
  )
  assertEquals(
    parseEstimateRequest({
      ...MINIMAL_BODY,
      origin_label: '   ',
    }).origin_label,
    null,
  )
})

Deno.test('validates geocode queries', () => {
  assertEquals(parseGeocodeQuery('  Tunis  '), 'Tunis')
  assertThrows(() => parseGeocodeQuery(null), ValidationError)
  assertThrows(() => parseGeocodeQuery(''), ValidationError)
  assertThrows(() => parseGeocodeQuery('a'), ValidationError)
  assertThrows(() => parseGeocodeQuery('x'.repeat(201)), ValidationError)
})

Deno.test('parses search and reverse geocode requests', () => {
  assertEquals(
    parseGeocodeRequest(new URLSearchParams({ q: ' Tunis ' })),
    { mode: 'search', query: 'Tunis' },
  )
  assertEquals(
    parseGeocodeRequest(
      new URLSearchParams({ lat: '36.8065', lon: '10.1815' }),
    ),
    { mode: 'reverse', coordinates: { lat: 36.8065, lon: 10.1815 } },
  )

  assertThrows(
    () =>
      parseGeocodeRequest(
        new URLSearchParams({ q: 'Tunis', lat: '36.8065', lon: '10.1815' }),
      ),
    ValidationError,
  )
  assertThrows(
    () => parseGeocodeRequest(new URLSearchParams({ lat: '36.8065' })),
    ValidationError,
  )
  assertThrows(
    () =>
      parseGeocodeRequest(
        new URLSearchParams({ lat: '48.8566', lon: '2.3522' }),
      ),
    ValidationError,
  )
})

Deno.test('parses the production tariffs fixture', () => {
  assertEquals(
    parseTariffs(fixture.default_tariffs),
    fixture.default_tariffs,
  )
})

Deno.test('rejects incoherent tariffs', () => {
  const base = fixture.default_tariffs

  assertThrows(
    () => parseTariffs({ ...base, currency: 'DINAR' }),
    ConfigurationError,
  )
  assertThrows(
    () => parseTariffs({ ...base, range_factor_min: 1.3 }),
    ConfigurationError,
  )
  assertThrows(
    () =>
      parseTariffs({
        ...base,
        traffic_multipliers: [
          { start: '07:00', end: '09:00', multiplier: 1.4 },
          { start: '08:00', end: '10:00', multiplier: 1.3 },
        ],
      }),
    ConfigurationError,
  )
  assertThrows(
    () =>
      parseTariffs({
        ...base,
        traffic_multipliers: [
          { start: '07:00', end: '09:00', multiplier: 0.9 },
        ],
      }),
    ConfigurationError,
  )
  assertThrows(
    () =>
      parseTariffs({
        ...base,
        waiting_millimes_per_step: 10,
        waiting_step_seconds: null,
      }),
    ConfigurationError,
  )
})

Deno.test('rejects invalid surcharge configuration', () => {
  const base = fixture.default_tariffs
  const withNight = (value: unknown): unknown => ({
    ...base,
    surcharges: {
      ...base.surcharges,
      night: { enabled: true, verified: false, value },
    },
  })

  assertThrows(
    () => parseTariffs(withNight({ percentage: 10, start: null, end: null })),
    ConfigurationError,
  )
  assertThrows(
    () => parseTariffs(withNight({ percentage: 0, start: '22:00', end: '05:00' })),
    ConfigurationError,
  )
  assertThrows(
    () =>
      parseTariffs({
        ...base,
        surcharges: {
          ...base.surcharges,
          airport: {
            ...base.surcharges.airport,
            value: {
              amount_millimes: null,
              zones: [
                { name: 'Tunis', lat: 36.851, lon: 10.2272, radius_m: 3000 },
                { name: 'tunis', lat: 36.86, lon: 10.22, radius_m: 3000 },
              ],
            },
          },
        },
      }),
    ConfigurationError,
  )
})

Deno.test('parses and filters geocode results', () => {
  const parsed = parseGeocodeResults([
    { label: ' Tunis Centre ', lat: 36.8065, lon: 10.1815 },
    { label: 'Paris', lat: 48.8566, lon: 2.3522 },
  ])
  assertEquals(parsed, [
    { label: 'Tunis Centre', lat: 36.8065, lon: 10.1815 },
  ])

  assertThrows(
    () => parseGeocodeResults({}),
    UpstreamInvalidResponseError,
  )
  assertThrows(
    () => parseGeocodeResults([{ label: 'Tunis' }]),
    UpstreamInvalidResponseError,
  )
  assertThrows(
    () => parseGeocodeResults([{ label: 'Tunis', lat: '36', lon: 10 }]),
    UpstreamInvalidResponseError,
  )
})
