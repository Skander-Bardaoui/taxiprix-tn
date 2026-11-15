import { parseAllowedOrigins } from '../_shared/cors.ts'
import {
  createGeocodeCache,
  DEFAULT_CACHE_TTL_SECONDS,
  normalizeCacheKey,
  normalizeReverseCacheKey,
} from '../_shared/geocode_cache.ts'
import { errorResponse } from '../_shared/http.ts'
import { createOrsClient } from '../_shared/ors.ts'
import { authenticateRequest, checkRateLimit } from '../_shared/supabase.ts'
import type { Coordinates } from '../_shared/types.ts'
import { createGeocodeHandler } from './handler.ts'

function cacheTtlSeconds(): number {
  const raw = Deno.env.get('GEOCODE_CACHE_TTL_SECONDS')?.trim()
  if (raw === undefined || raw === '') {
    return DEFAULT_CACHE_TTL_SECONDS
  }
  const seconds = Number(raw)
  return Number.isInteger(seconds) && seconds > 0
    ? seconds
    : DEFAULT_CACHE_TTL_SECONDS
}

const ors = createOrsClient(Deno.env.get('ORS_API_KEY'))
const cache = createGeocodeCache(cacheTtlSeconds())

async function search(query: string) {
  const key = normalizeCacheKey(query)
  const cached = cache.get(key)
  if (cached !== null) {
    return cached
  }
  const results = await ors.geocode(query)
  cache.set(key, results)
  return results
}

async function reverse(coordinates: Coordinates) {
  const key = normalizeReverseCacheKey(coordinates)
  const cached = cache.get(key)
  if (cached !== null) {
    return cached
  }
  const results = await ors.reverse(coordinates)
  cache.set(key, results)
  return results
}

Deno.serve(async (request: Request): Promise<Response> => {
  try {
    const allowedOrigins = parseAllowedOrigins(
      Deno.env.get('ALLOWED_ORIGINS'),
    )
    const handler = createGeocodeHandler({
      authenticate: authenticateRequest,
      consumeRateLimit: checkRateLimit,
      search,
      reverse,
      allowedOrigins,
    })
    return await handler(request)
  } catch (error) {
    return errorResponse(request, error, [])
  }
})
