import {
  MethodNotAllowedError,
  PayloadTooLargeError,
  ValidationError,
} from '../_shared/errors.ts'
import {
  errorResponse,
  jsonResponse,
  readJsonBody,
  requireMethod,
} from '../_shared/http.ts'
import { MAX_REQUEST_BYTES } from '../_shared/validation.ts'
import { assertEquals, assertRejects, assertThrows } from './asserts.ts'

const ALLOWED = ['https://app.test']

function request(
  body: string | null = null,
  headers: Record<string, string> = {},
): Request {
  const requestHeaders = new Headers(headers)
  requestHeaders.set('origin', ALLOWED[0] ?? '')
  return new Request('https://functions.test/estimate', {
    method: body === null ? 'GET' : 'POST',
    headers: requestHeaders,
    body,
  })
}

Deno.test('reads valid JSON bodies', async () => {
  assertEquals(await readJsonBody(request('{"a":1}')), { a: 1 })
})

Deno.test('rejects empty, invalid or oversized bodies', async () => {
  await assertRejects(
    () => readJsonBody(request('   ')),
    ValidationError,
    'empty body',
  )
  await assertRejects(
    () => readJsonBody(request('{oops')),
    ValidationError,
    'invalid JSON',
  )
  await assertRejects(
    () => readJsonBody(request('{}', {
      'content-length': String(MAX_REQUEST_BYTES + 1),
    })),
    PayloadTooLargeError,
    'declared size',
  )
  await assertRejects(
    () => readJsonBody(request('x'.repeat(MAX_REQUEST_BYTES + 1))),
    PayloadTooLargeError,
    'actual size',
  )
})

Deno.test('enforces the expected HTTP method', () => {
  requireMethod(request(), 'GET')
  assertThrows(() => requireMethod(request(), 'POST'), MethodNotAllowedError)
})

Deno.test('builds JSON responses with CORS and no-store caching', async () => {
  const response = jsonResponse(request(), { ok: true }, 200, ALLOWED)
  assertEquals(response.status, 200)
  assertEquals(response.headers.get('access-control-allow-origin'), ALLOWED[0])
  assertEquals(response.headers.get('cache-control'), 'no-store')
  assertEquals(await response.json(), { ok: true })

  const error = errorResponse(request(), new ValidationError('Invalide.'), ALLOWED)
  assertEquals(error.status, 422)
  assertEquals(await error.json(), {
    detail: 'Invalide.',
    code: 'invalid_request',
  })
})
