import {
  ConfigurationError,
  RouteNotFoundError,
  UpstreamAuthenticationError,
  UpstreamInvalidResponseError,
  UpstreamQuotaError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from '../_shared/errors.ts'
import {
  MAX_ROUTE_GEOMETRY_POINTS,
  ORS_GEOCODE_URL,
  ORS_REVERSE_GEOCODE_URL,
  createOrsClient,
} from '../_shared/ors.ts'
import { assertEquals, assertRejects } from './asserts.ts'
import { TUNIS_CARTHAGE, TUNIS_CENTRE } from './helpers.ts'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function statusCode(error: Error): number {
  const status = (error as { readonly status?: unknown }).status
  return typeof status === 'number' ? status : 0
}

const GEOCODE_PAYLOAD = {
  features: [
    {
      properties: { label: 'Tunis, Tunisie' },
      geometry: { coordinates: [10.1815, 36.8065] },
    },
    {
      properties: { name: 'Paris' },
      geometry: { coordinates: [2.3522, 48.8566] },
    },
  ],
}

const DIRECTIONS_PAYLOAD = {
  features: [
    {
      properties: { summary: { distance: 9000, duration: 1200 } },
      geometry: {
        type: 'LineString',
        coordinates: [
          [10.1815, 36.8065],
          [10.2272, 36.851],
        ],
      },
    },
  ],
}

Deno.test('geocodes through ORS and filters foreign results', async () => {
  let capturedUrl = ''
  let capturedInit: RequestInit | undefined
  const client = createOrsClient(' test-key ', async (input, init) => {
    capturedUrl = String(input)
    capturedInit = init
    return jsonResponse(GEOCODE_PAYLOAD)
  })

  const results = await client.geocode(' Tunis ')

  const url = new URL(capturedUrl)
  assertEquals(url.origin + url.pathname, ORS_GEOCODE_URL)
  assertEquals(url.searchParams.get('text'), ' Tunis ')
  assertEquals(url.searchParams.get('boundary.country'), 'TN')
  assertEquals(url.searchParams.get('size'), '5')

  const headers = new Headers(capturedInit?.headers)
  assertEquals(headers.get('Authorization'), 'test-key')
  assertEquals(results, [
    { label: 'Tunis, Tunisie', lat: 36.8065, lon: 10.1815 },
  ])
})

Deno.test('reverse geocodes through ORS and filters foreign results', async () => {
  let capturedUrl = ''
  let capturedInit: RequestInit | undefined
  const client = createOrsClient('test-key', async (input, init) => {
    capturedUrl = String(input)
    capturedInit = init
    return jsonResponse(GEOCODE_PAYLOAD)
  })

  const results = await client.reverse(TUNIS_CENTRE)

  const url = new URL(capturedUrl)
  assertEquals(url.origin + url.pathname, ORS_REVERSE_GEOCODE_URL)
  assertEquals(url.searchParams.get('point.lat'), '36.8065')
  assertEquals(url.searchParams.get('point.lon'), '10.1815')
  assertEquals(url.searchParams.get('boundary.country'), 'TN')
  assertEquals(url.searchParams.get('size'), '1')

  const headers = new Headers(capturedInit?.headers)
  assertEquals(headers.get('Authorization'), 'test-key')
  assertEquals(results, [
    { label: 'Tunis, Tunisie', lat: 36.8065, lon: 10.1815 },
  ])
})

Deno.test('routes through ORS with lon-lat coordinates', async () => {
  let capturedBody = ''
  let capturedInit: RequestInit | undefined
  const client = createOrsClient('test-key', async (_input, init) => {
    capturedInit = init
    capturedBody = typeof init?.body === 'string' ? init.body : ''
    return jsonResponse(DIRECTIONS_PAYLOAD)
  })

  const route = await client.route(TUNIS_CENTRE, TUNIS_CARTHAGE)

  assertEquals(JSON.parse(capturedBody), {
    coordinates: [
      [10.1815, 36.8065],
      [10.2272, 36.851],
    ],
    instructions: false,
  })
  const headers = new Headers(capturedInit?.headers)
  assertEquals(headers.get('Authorization'), 'test-key')
  assertEquals(route.distance_m, 9000)
  assertEquals(route.duration_s, 1200)
  assertEquals(route.geometry.type, 'LineString')
  assertEquals(route.geometry.coordinates.length, 2)
})

Deno.test('requires an API key for geocoding and routing', async () => {
  const client = createOrsClient(null)
  const geocodeError = await assertRejects(
    () => client.geocode('Tunis'),
    ConfigurationError,
    'geocode without key',
  )
  assertEquals(
    geocodeError instanceof ConfigurationError ? geocodeError.code : '',
    'ors_configuration_error',
  )
  const routeError = await assertRejects(
    () => client.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    ConfigurationError,
    'route without key',
  )
  assertEquals(
    routeError instanceof ConfigurationError ? routeError.code : '',
    'ors_configuration_error',
  )
})

Deno.test('maps upstream timeouts to 504', async () => {
  const client = createOrsClient('key', async () => {
    throw new DOMException('timed out', 'TimeoutError')
  })
  const error = await assertRejects(
    () => client.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    UpstreamTimeoutError,
  )
  assertEquals(statusCode(error), 504)
})

Deno.test('maps network failures to 502', async () => {
  const client = createOrsClient('key', async () => {
    throw new TypeError('network down')
  })
  const error = await assertRejects(
    () => client.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    UpstreamUnavailableError,
  )
  assertEquals(statusCode(error), 502)
})

Deno.test('maps ORS HTTP errors', async () => {
  const cases: ReadonlyArray<{
    readonly status: number
    readonly expected: new (...args: never[]) => Error
    readonly expectedStatus: number
  }> = [
    { status: 401, expected: UpstreamAuthenticationError, expectedStatus: 503 },
    { status: 403, expected: UpstreamQuotaError, expectedStatus: 503 },
    { status: 429, expected: UpstreamQuotaError, expectedStatus: 503 },
    { status: 500, expected: UpstreamUnavailableError, expectedStatus: 502 },
    { status: 400, expected: UpstreamUnavailableError, expectedStatus: 502 },
  ]

  for (const testCase of cases) {
    const client = createOrsClient('key', async () =>
      jsonResponse({ error: 'failure' }, testCase.status),
    )
    const error = await assertRejects(
      () => client.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
      testCase.expected,
      `status ${testCase.status}`,
    )
    assertEquals(
      statusCode(error),
      testCase.expectedStatus,
      `status ${testCase.status}`,
    )
  }
})

Deno.test('maps a missing route to 422', async () => {
  const client = createOrsClient('key', async () => jsonResponse({}, 404))
  const error = await assertRejects(
    () => client.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    RouteNotFoundError,
  )
  assertEquals(statusCode(error), 422)
})

Deno.test('rejects invalid upstream payloads', async () => {
  const invalidJson = createOrsClient(
    'key',
    async () => new Response('not json', { status: 200 }),
  )
  await assertRejects(
    () => invalidJson.geocode('Tunis'),
    UpstreamInvalidResponseError,
  )

  const invalidGeocode = createOrsClient('key', async () =>
    jsonResponse({ features: 'nope' }),
  )
  await assertRejects(
    () => invalidGeocode.geocode('Tunis'),
    UpstreamInvalidResponseError,
  )

  const emptyFeatures = createOrsClient('key', async () =>
    jsonResponse({ features: [] }),
  )
  await assertRejects(
    () => emptyFeatures.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    RouteNotFoundError,
  )

  const invalidGeometry = createOrsClient('key', async () =>
    jsonResponse({
      features: [
        {
          properties: { summary: { distance: 9000, duration: 1200 } },
          geometry: { type: 'Polygon', coordinates: [] },
        },
      ],
    }),
  )
  await assertRejects(
    () => invalidGeometry.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    UpstreamInvalidResponseError,
  )

  const invalidSummary = createOrsClient('key', async () =>
    jsonResponse({
      features: [
        {
          properties: { summary: { distance: 0, duration: 1200 } },
          geometry: { type: 'LineString', coordinates: [[10, 36], [11, 36]] },
        },
      ],
    }),
  )
  await assertRejects(
    () => invalidSummary.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    UpstreamInvalidResponseError,
  )

  const oversizedGeometry = createOrsClient('key', async () =>
    jsonResponse({
      features: [
        {
          properties: { summary: { distance: 9000, duration: 1200 } },
          geometry: {
            type: 'LineString',
            coordinates: Array.from(
              { length: MAX_ROUTE_GEOMETRY_POINTS + 1 },
              () => [10, 36],
            ),
          },
        },
      ],
    }),
  )
  await assertRejects(
    () => oversizedGeometry.route(TUNIS_CENTRE, TUNIS_CARTHAGE),
    UpstreamInvalidResponseError,
  )
})
