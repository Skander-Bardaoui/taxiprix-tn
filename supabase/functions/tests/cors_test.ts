import { CorsConfigurationError, ForbiddenError } from '../_shared/errors.ts'
import {
  assertOriginAllowed,
  corsHeadersFor,
  parseAllowedOrigins,
  preflightResponse,
  withCors,
} from '../_shared/cors.ts'
import { assertEquals, assertThrows } from './asserts.ts'

const ALLOWED = parseAllowedOrigins('https://app.example.com')

function requestWithOrigin(origin: string | null, method = 'GET'): Request {
  const headers = new Headers()
  if (origin !== null) {
    headers.set('origin', origin)
  }
  return new Request('https://functions.example.com/estimate', {
    method,
    headers,
  })
}

Deno.test('defaults allowed origins to the local Vite server', () => {
  assertEquals(parseAllowedOrigins(undefined), [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ])
  assertEquals(parseAllowedOrigins('   '), [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ])
})

Deno.test('never accepts a wildcard origin', () => {
  assertThrows(() => parseAllowedOrigins('*'), CorsConfigurationError)
  assertThrows(
    () => parseAllowedOrigins('https://app.example.com,*'),
    CorsConfigurationError,
  )
})

Deno.test('rejects origins with a path or invalid scheme', () => {
  assertThrows(
    () => parseAllowedOrigins('https://app.example.com/'),
    CorsConfigurationError,
  )
  assertThrows(() => parseAllowedOrigins('not a url'), CorsConfigurationError)
  assertThrows(
    () => parseAllowedOrigins('ftp://app.example.com'),
    CorsConfigurationError,
  )
})

Deno.test('deduplicates allowed origins', () => {
  assertEquals(
    parseAllowedOrigins('https://a.example.com, https://a.example.com'),
    ['https://a.example.com'],
  )
})

Deno.test('adds CORS headers only for allowed origins', () => {
  const allowed = corsHeadersFor(requestWithOrigin('https://app.example.com'), ALLOWED)
  assertEquals(
    allowed.get('Access-Control-Allow-Origin'),
    'https://app.example.com',
  )
  assertEquals(allowed.get('Vary'), 'Origin')

  const disallowed = corsHeadersFor(
    requestWithOrigin('https://evil.example.com'),
    ALLOWED,
  )
  assertEquals(disallowed.get('Access-Control-Allow-Origin'), null)

  const anonymous = corsHeadersFor(requestWithOrigin(null), ALLOWED)
  assertEquals(anonymous.get('Access-Control-Allow-Origin'), null)
})

Deno.test('answers preflight requests', () => {
  assertEquals(preflightResponse(requestWithOrigin(null), ALLOWED), null)

  const allowed = preflightResponse(
    requestWithOrigin('https://app.example.com', 'OPTIONS'),
    ALLOWED,
  )
  assertEquals(allowed?.status, 204)
  assertEquals(
    allowed?.headers.get('Access-Control-Allow-Origin'),
    'https://app.example.com',
  )

  const refused = preflightResponse(
    requestWithOrigin('https://evil.example.com', 'OPTIONS'),
    ALLOWED,
  )
  assertEquals(refused?.status, 403)

  const missing = preflightResponse(
    requestWithOrigin(null, 'OPTIONS'),
    ALLOWED,
  )
  assertEquals(missing?.status, 403)
})

Deno.test('rejects disallowed origins outside preflight', () => {
  assertOriginAllowed(requestWithOrigin('https://app.example.com'), ALLOWED)
  assertOriginAllowed(requestWithOrigin(null), ALLOWED)
  assertThrows(
    () => assertOriginAllowed(requestWithOrigin('https://evil.example.com'), ALLOWED),
    ForbiddenError,
  )
})

Deno.test('wraps responses with CORS headers and keeps the payload', async () => {
  const response = new Response(JSON.stringify({ ok: true }), {
    status: 201,
    headers: { 'content-type': 'application/json' },
  })
  const wrapped = withCors(
    response,
    requestWithOrigin('https://app.example.com'),
    ALLOWED,
  )
  assertEquals(wrapped.status, 201)
  assertEquals(
    wrapped.headers.get('Access-Control-Allow-Origin'),
    'https://app.example.com',
  )
  assertEquals(await wrapped.json(), { ok: true })
})
