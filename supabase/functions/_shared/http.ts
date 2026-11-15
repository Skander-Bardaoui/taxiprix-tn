import { corsHeadersFor } from './cors.ts'
import {
  MethodNotAllowedError,
  PayloadTooLargeError,
  ValidationError,
  toErrorResponse,
} from './errors.ts'
import { MAX_REQUEST_BYTES } from './validation.ts'

const JSON_CONTENT_TYPE = 'application/json; charset=utf-8'

export function jsonResponse(
  request: Request,
  body: unknown,
  status: number,
  allowedOrigins: readonly string[],
): Response {
  const headers = corsHeadersFor(request, allowedOrigins)
  headers.set('content-type', JSON_CONTENT_TYPE)
  headers.set('cache-control', 'no-store')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('referrer-policy', 'no-referrer')
  return new Response(JSON.stringify(body), { status, headers })
}

export function errorResponse(
  request: Request,
  error: unknown,
  allowedOrigins: readonly string[],
): Response {
  const { status, body } = toErrorResponse(error)
  return jsonResponse(request, body, status, allowedOrigins)
}

export function requireMethod(request: Request, expected: string): void {
  if (request.method !== expected) {
    throw new MethodNotAllowedError()
  }
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const declaredLength = request.headers.get('content-length')
  if (declaredLength !== null) {
    const size = Number(declaredLength)
    if (!Number.isFinite(size) || size < 0 || size > MAX_REQUEST_BYTES) {
      throw new PayloadTooLargeError()
    }
  }

  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_REQUEST_BYTES) {
    throw new PayloadTooLargeError()
  }
  if (text.trim() === '') {
    throw new ValidationError('Le corps de la requête est vide.')
  }

  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new ValidationError(
      'Le corps de la requête doit être un JSON valide.',
    )
  }
}
