import { assertOriginAllowed, preflightResponse } from '../_shared/cors.ts'
import { RateLimitError } from '../_shared/errors.ts'
import { errorResponse, jsonResponse, requireMethod } from '../_shared/http.ts'
import type {
  Coordinates,
  GeocodeResult,
  UserIdentity,
} from '../_shared/types.ts'
import { parseGeocodeRequest } from '../_shared/validation.ts'

export const GEOCODE_RATE_LIMIT = 120
export const GEOCODE_RATE_WINDOW_SECONDS = 60
export const GEOCODE_ACTION = 'geocode'

export interface GeocodeDependencies {
  readonly authenticate: (request: Request) => Promise<UserIdentity>
  readonly consumeRateLimit: (
    userId: string,
    action: string,
    limit: number,
    windowSeconds: number,
  ) => Promise<boolean>
  readonly search: (query: string) => Promise<readonly GeocodeResult[]>
  readonly reverse: (
    coordinates: Coordinates,
  ) => Promise<readonly GeocodeResult[]>
  readonly allowedOrigins: readonly string[]
}

export function createGeocodeHandler(
  dependencies: GeocodeDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = preflightResponse(request, dependencies.allowedOrigins)
    if (preflight !== null) {
      return preflight
    }

    try {
      assertOriginAllowed(request, dependencies.allowedOrigins)
      requireMethod(request, 'GET')

      const user = await dependencies.authenticate(request)
      const allowed = await dependencies.consumeRateLimit(
        user.id,
        GEOCODE_ACTION,
        GEOCODE_RATE_LIMIT,
        GEOCODE_RATE_WINDOW_SECONDS,
      )
      if (!allowed) {
        throw new RateLimitError(
          'Trop de recherches. Veuillez patienter avant de réessayer.',
        )
      }

      const geocodeRequest = parseGeocodeRequest(
        new URL(request.url).searchParams,
      )
      const results =
        geocodeRequest.mode === 'search'
          ? await dependencies.search(geocodeRequest.query)
          : await dependencies.reverse(geocodeRequest.coordinates)
      return jsonResponse(
        request,
        results,
        200,
        dependencies.allowedOrigins,
      )
    } catch (error) {
      return errorResponse(request, error, dependencies.allowedOrigins)
    }
  }
}
