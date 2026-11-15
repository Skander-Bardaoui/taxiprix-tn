import { createEstimateHandler } from '../estimate/handler.ts'
import { createGeocodeHandler } from '../geocode/handler.ts'
import {
  UnauthorizedError,
  UpstreamQuotaError,
} from '../_shared/errors.ts'
import type { EstimateInsert } from '../_shared/types.ts'
import { assertEquals } from './asserts.ts'
import { findGoldenCase, fixture, TUNIS_CARTHAGE, TUNIS_CENTRE } from './helpers.ts'

const ALLOWED = ['https://app.test']
const USER = { id: 'user-1' }
const PEAK_BODY = {
  origin: TUNIS_CENTRE,
  destination: TUNIS_CARTHAGE,
  departure_time: '2026-11-16T07:30:00',
}

interface ErrorPayload {
  readonly detail: string
  readonly code: string
}

interface EstimatePayload {
  readonly estimate_id: string
  readonly price_min: number
  readonly price_max: number
  readonly duration_min: number
  readonly warnings: readonly string[]
  readonly route_geometry: {
    readonly type: string
    readonly coordinates: readonly (readonly number[])[]
  }
}

const GEOMETRY = {
  type: 'LineString' as const,
  coordinates: [
    [10.1815, 36.8065],
    [10.2272, 36.851],
  ] as const,
}

function withHeaders(
  method: string,
  url: string,
  headers: Record<string, string> = {},
  body: string | null = null,
): Request {
  const requestHeaders = new Headers(headers)
  if (!requestHeaders.has('origin')) {
    requestHeaders.set('origin', ALLOWED[0] ?? '')
  }
  requestHeaders.set('authorization', 'Bearer token')
  return new Request(url, { method, headers: requestHeaders, body })
}

function geocodeRequest(
  query = 'Tunis',
  method = 'GET',
  headers: Record<string, string> = {},
): Request {
  return withHeaders(
    method,
    `https://functions.test/geocode?q=${encodeURIComponent(query)}`,
    headers,
  )
}

function reverseGeocodeRequest(
  lat = 36.8065,
  lon = 10.1815,
  method = 'GET',
  headers: Record<string, string> = {},
): Request {
  return withHeaders(
    method,
    `https://functions.test/geocode?lat=${lat}&lon=${lon}`,
    headers,
  )
}

function estimateRequest(
  body: unknown,
  method = 'POST',
  headers: Record<string, string> = {},
): Request {
  return withHeaders(
    method,
    'https://functions.test/estimate',
    { ...headers, 'content-type': 'application/json' },
    method === 'GET' || method === 'HEAD'
      ? null
      : typeof body === 'string'
        ? body
        : JSON.stringify(body),
  )
}

function geocodeDependencies(
  overrides: Partial<Parameters<typeof createGeocodeHandler>[0]> = {},
) {
  return {
    authenticate: async () => USER,
    consumeRateLimit: async () => true,
    search: async () => [
      { label: 'Tunis, Tunisie', lat: 36.8065, lon: 10.1815 },
    ],
    reverse: async () => [
      { label: 'Avenue Habib Bourguiba, Tunis', lat: 36.8065, lon: 10.1815 },
    ],
    allowedOrigins: ALLOWED,
    ...overrides,
  }
}

function estimateDependencies(
  overrides: Partial<Parameters<typeof createEstimateHandler>[0]> = {},
) {
  return {
    authenticate: async () => USER,
    consumeRateLimit: async () => true,
    loadTariffs: async () => fixture.default_tariffs,
    route: async () => ({
      distance_m: 9000,
      duration_s: 1200,
      geometry: GEOMETRY,
    }),
    saveEstimate: async () => 'estimate-1',
    allowedOrigins: ALLOWED,
    ...overrides,
  }
}

Deno.test('geocode returns results for authenticated users', async () => {
  let receivedAction = ''
  let receivedLimit = 0
  const handler = createGeocodeHandler(
    geocodeDependencies({
      consumeRateLimit: async (_userId, action, limit) => {
        receivedAction = action
        receivedLimit = limit
        return true
      },
    }),
  )

  const response = await handler(geocodeRequest())
  assertEquals(response.status, 200)
  assertEquals(
    response.headers.get('access-control-allow-origin'),
    'https://app.test',
  )
  assertEquals(response.headers.get('cache-control'), 'no-store')
  assertEquals(await response.json(), [
    { label: 'Tunis, Tunisie', lat: 36.8065, lon: 10.1815 },
  ])
  assertEquals(receivedAction, 'geocode')
  assertEquals(receivedLimit, 120)
})

Deno.test('geocode reverse resolves a map point', async () => {
  let received: unknown = null
  const handler = createGeocodeHandler(
    geocodeDependencies({
      reverse: async (coordinates) => {
        received = coordinates
        return [
          {
            label: 'Avenue Habib Bourguiba, Tunis',
            lat: coordinates.lat,
            lon: coordinates.lon,
          },
        ]
      },
    }),
  )

  const response = await handler(reverseGeocodeRequest())
  assertEquals(response.status, 200)
  assertEquals(received, { lat: 36.8065, lon: 10.1815 })
  assertEquals(await response.json(), [
    {
      label: 'Avenue Habib Bourguiba, Tunis',
      lat: 36.8065,
      lon: 10.1815,
    },
  ])
})

Deno.test('geocode rejects ambiguous or incomplete reverse parameters', async () => {
  const handler = createGeocodeHandler(geocodeDependencies())

  const ambiguous = await handler(
    withHeaders(
      'GET',
      'https://functions.test/geocode?q=Tunis&lat=36.8065&lon=10.1815',
    ),
  )
  assertEquals(ambiguous.status, 422)

  const incomplete = await handler(
    withHeaders('GET', 'https://functions.test/geocode?lat=36.8065'),
  )
  assertEquals(incomplete.status, 422)

  const outside = await handler(reverseGeocodeRequest(48.8566, 2.3522))
  assertEquals(outside.status, 422)
})

Deno.test('geocode rejects missing authentication', async () => {
  const handler = createGeocodeHandler(
    geocodeDependencies({
      authenticate: async () => {
        throw new UnauthorizedError()
      },
    }),
  )
  const response = await handler(geocodeRequest())
  assertEquals(response.status, 401)
  const payload = (await response.json()) as ErrorPayload
  assertEquals(payload.code, 'unauthorized')
})

Deno.test('geocode enforces the per-user rate limit', async () => {
  const handler = createGeocodeHandler(
    geocodeDependencies({ consumeRateLimit: async () => false }),
  )
  const response = await handler(geocodeRequest())
  assertEquals(response.status, 429)
  const payload = (await response.json()) as ErrorPayload
  assertEquals(payload.code, 'rate_limit_exceeded')
})

Deno.test('geocode validates queries and methods', async () => {
  const handler = createGeocodeHandler(geocodeDependencies())
  const shortQuery = await handler(geocodeRequest('a'))
  assertEquals(shortQuery.status, 422)
  assertEquals(((await shortQuery.json()) as ErrorPayload).code, 'invalid_request')

  const wrongMethod = await handler(geocodeRequest('Tunis', 'POST'))
  assertEquals(wrongMethod.status, 405)
})

Deno.test('geocode rejects disallowed origins', async () => {
  const handler = createGeocodeHandler(geocodeDependencies())
  const response = await handler(
    withHeaders('GET', 'https://functions.test/geocode?q=Tunis', {
      origin: 'https://evil.test',
    }),
  )
  assertEquals(response.status, 403)
  assertEquals(response.headers.get('access-control-allow-origin'), null)
})

Deno.test('geocode answers CORS preflight', async () => {
  const handler = createGeocodeHandler(geocodeDependencies())
  const response = await handler(
    withHeaders('OPTIONS', 'https://functions.test/geocode?q=Tunis'),
  )
  assertEquals(response.status, 204)
  assertEquals(
    response.headers.get('access-control-allow-origin'),
    'https://app.test',
  )
})

Deno.test('estimate reproduces the golden peak case and persists it', async () => {
  const goldenCase = findGoldenCase('reference_route_9_km_peak')
  let saved: EstimateInsert | null = null
  const handler = createEstimateHandler(
    estimateDependencies({
      saveEstimate: async (estimate) => {
        saved = estimate
        return 'estimate-1'
      },
    }),
  )

  const response = await handler(estimateRequest(PEAK_BODY))
  assertEquals(response.status, 200)
  const payload = (await response.json()) as EstimatePayload
  assertEquals(payload.estimate_id, 'estimate-1')
  assertEquals(payload.price_min, goldenCase.expected.price_min)
  assertEquals(payload.price_max, goldenCase.expected.price_max)
  assertEquals(payload.duration_min, goldenCase.expected.duration_min)
  assertEquals(payload.warnings, goldenCase.expected.warnings)
  assertEquals(payload.route_geometry.type, 'LineString')

  const insert = saved as EstimateInsert | null
  if (insert === null) {
    throw new Error('estimate was not persisted')
  }
  assertEquals(insert.user_id, 'user-1')
  assertEquals(insert.distance_m, 9000)
  assertEquals(insert.duration_s, 1680)
  assertEquals(insert.departure_time, '2026-11-16T06:30:00.000Z')
  assertEquals(insert.surcharges_json, [])
})

Deno.test('estimate forwards forced surcharges and labels', async () => {
  const goldenCase = findGoldenCase('production_supplements_unconfigured')
  let saved: EstimateInsert | null = null
  const handler = createEstimateHandler(
    estimateDependencies({
      route: async () => ({
        distance_m: 1000,
        duration_s: 600,
        geometry: GEOMETRY,
      }),
      saveEstimate: async (estimate) => {
        saved = estimate
        return 'estimate-2'
      },
    }),
  )

  const response = await handler(
    estimateRequest({
      origin: TUNIS_CARTHAGE,
      destination: TUNIS_CENTRE,
      departure_time: '2026-11-16T23:00:00',
      force_night: true,
      force_airport: true,
      luggage_count: 2,
      origin_label: 'Tunis Centre',
      dest_label: 'Aéroport Tunis-Carthage',
    }),
  )
  assertEquals(response.status, 200)
  const payload = (await response.json()) as EstimatePayload
  assertEquals(payload.price_min, goldenCase.expected.price_min)
  assertEquals(payload.price_max, goldenCase.expected.price_max)
  assertEquals(payload.warnings, goldenCase.expected.warnings)

  const insert = saved as EstimateInsert | null
  if (insert === null) {
    throw new Error('estimate was not persisted')
  }
  assertEquals(insert.origin_label, 'Tunis Centre')
  assertEquals(insert.dest_label, 'Aéroport Tunis-Carthage')
  assertEquals(insert.duration_s, 600)
})

Deno.test('estimate rejects invalid bodies and methods', async () => {
  const handler = createEstimateHandler(estimateDependencies())
  const invalid = await handler(estimateRequest({}))
  assertEquals(invalid.status, 422)

  const malformed = await handler(estimateRequest('{oops'))
  assertEquals(malformed.status, 422)

  const wrongMethod = await handler(
    estimateRequest({}, 'GET'),
  )
  assertEquals(wrongMethod.status, 405)
})

Deno.test('estimate rejects missing authentication', async () => {
  const handler = createEstimateHandler(
    estimateDependencies({
      authenticate: async () => {
        throw new UnauthorizedError()
      },
    }),
  )
  const response = await handler(estimateRequest(PEAK_BODY))
  assertEquals(response.status, 401)
})

Deno.test('estimate enforces the rate limit and maps upstream errors', async () => {
  const rateLimited = createEstimateHandler(
    estimateDependencies({ consumeRateLimit: async () => false }),
  )
  const limited = await rateLimited(estimateRequest(PEAK_BODY))
  assertEquals(limited.status, 429)

  const upstream = createEstimateHandler(
    estimateDependencies({
      route: async () => {
        throw new UpstreamQuotaError('Quota dépassé.')
      },
    }),
  )
  const failed = await upstream(estimateRequest(PEAK_BODY))
  assertEquals(failed.status, 503)
  assertEquals(
    ((await failed.json()) as ErrorPayload).code,
    'upstream_quota_exceeded',
  )
})

Deno.test('estimate hides persistence failures', async () => {
  const handler = createEstimateHandler(
    estimateDependencies({
      saveEstimate: async () => {
        throw new Error('database secret detail')
      },
    }),
  )
  const response = await handler(estimateRequest(PEAK_BODY))
  assertEquals(response.status, 500)
  const payload = (await response.json()) as ErrorPayload
  assertEquals(payload.code, 'internal_error')
  assertEquals(payload.detail.includes('secret'), false)
})
