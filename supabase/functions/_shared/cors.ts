import { CorsConfigurationError, ForbiddenError } from './errors.ts'

export const DEFAULT_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
] as const

const ALLOWED_METHODS = 'GET, POST, OPTIONS'
const ALLOWED_HEADERS = 'authorization, apikey, content-type, x-client-info'
const MAX_AGE_SECONDS = '86400'

function normalizeOrigin(value: string): string {
  const trimmed = value.trim()
  if (trimmed === '*') {
    throw new CorsConfigurationError(
      'ALLOWED_ORIGINS ne doit jamais contenir « * ».',
    )
  }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new CorsConfigurationError(
      `Origine CORS invalide : ${trimmed}.`,
    )
  }

  if (url.origin !== trimmed) {
    throw new CorsConfigurationError(
      `Origine CORS invalide : ${trimmed}. Utilisez une origine sans chemin.`,
    )
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CorsConfigurationError(
      `Origine CORS invalide : ${trimmed}.`,
    )
  }
  return url.origin
}

export function parseAllowedOrigins(
  rawValue: string | undefined,
): readonly string[] {
  const source =
    rawValue === undefined || rawValue.trim() === ''
      ? DEFAULT_DEV_ORIGINS.join(',')
      : rawValue

  const origins = source
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0)
    .map(normalizeOrigin)

  if (origins.length === 0) {
    throw new CorsConfigurationError(
      'ALLOWED_ORIGINS doit contenir au moins une origine.',
    )
  }

  return [...new Set(origins)]
}

export function corsHeadersFor(
  request: Request,
  allowedOrigins: readonly string[],
): Headers {
  const headers = new Headers({
    Vary: 'Origin',
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Max-Age': MAX_AGE_SECONDS,
  })

  const origin = request.headers.get('origin')
  if (origin !== null && allowedOrigins.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
  }
  return headers
}

export function assertOriginAllowed(
  request: Request,
  allowedOrigins: readonly string[],
): void {
  const origin = request.headers.get('origin')
  if (origin !== null && !allowedOrigins.includes(origin)) {
    throw new ForbiddenError()
  }
}

export function preflightResponse(
  request: Request,
  allowedOrigins: readonly string[],
): Response | null {
  if (request.method !== 'OPTIONS') {
    return null
  }

  const origin = request.headers.get('origin')
  if (origin === null || !allowedOrigins.includes(origin)) {
    return new Response(null, {
      status: 403,
      headers: corsHeadersFor(request, allowedOrigins),
    })
  }

  return new Response(null, {
    status: 204,
    headers: corsHeadersFor(request, allowedOrigins),
  })
}

export function withCors(
  response: Response,
  request: Request,
  allowedOrigins: readonly string[],
): Response {
  const headers = new Headers(response.headers)
  const corsHeaders = corsHeadersFor(request, allowedOrigins)
  corsHeaders.forEach((value, key) => {
    headers.set(key, value)
  })
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
