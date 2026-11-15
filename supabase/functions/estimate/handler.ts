import { assertOriginAllowed, preflightResponse } from '../_shared/cors.ts'
import { departureTimeToUtcIso } from '../_shared/datetime.ts'
import { RateLimitError } from '../_shared/errors.ts'
import { estimateFare } from '../_shared/fare.ts'
import {
  errorResponse,
  jsonResponse,
  readJsonBody,
  requireMethod,
} from '../_shared/http.ts'
import type { RouteResult } from '../_shared/ors.ts'
import type {
  EstimateInsert,
  EstimateResponseBody,
  Tariffs,
  UserIdentity,
} from '../_shared/types.ts'
import { parseEstimateRequest } from '../_shared/validation.ts'

export const ESTIMATE_RATE_LIMIT = 20
export const ESTIMATE_RATE_WINDOW_SECONDS = 60
export const ESTIMATE_ACTION = 'estimate'

export interface EstimateDependencies {
  readonly authenticate: (request: Request) => Promise<UserIdentity>
  readonly consumeRateLimit: (
    userId: string,
    action: string,
    limit: number,
    windowSeconds: number,
  ) => Promise<boolean>
  readonly loadTariffs: () => Promise<Tariffs>
  readonly route: (
    origin: { readonly lat: number; readonly lon: number },
    destination: { readonly lat: number; readonly lon: number },
  ) => Promise<RouteResult>
  readonly saveEstimate: (estimate: EstimateInsert) => Promise<string>
  readonly allowedOrigins: readonly string[]
}

export function createEstimateHandler(
  dependencies: EstimateDependencies,
): (request: Request) => Promise<Response> {
  return async (request: Request): Promise<Response> => {
    const preflight = preflightResponse(request, dependencies.allowedOrigins)
    if (preflight !== null) {
      return preflight
    }

    try {
      assertOriginAllowed(request, dependencies.allowedOrigins)
      requireMethod(request, 'POST')

      const user = await dependencies.authenticate(request)
      const allowed = await dependencies.consumeRateLimit(
        user.id,
        ESTIMATE_ACTION,
        ESTIMATE_RATE_LIMIT,
        ESTIMATE_RATE_WINDOW_SECONDS,
      )
      if (!allowed) {
        throw new RateLimitError(
          'Trop d’estimations. Veuillez patienter avant de réessayer.',
        )
      }

      const payload = parseEstimateRequest(await readJsonBody(request))
      const tariffs = await dependencies.loadTariffs()
      const route = await dependencies.route(
        payload.origin,
        payload.destination,
      )

      const fare = estimateFare(route.distance_m, route.duration_s, tariffs, {
        departureTime: payload.departure_time,
        origin: payload.origin,
        destination: payload.destination,
        forceNightSurcharge: payload.force_night,
        forceAirportSurcharge: payload.force_airport,
        luggageCount: payload.luggage_count,
      })

      const estimateId = await dependencies.saveEstimate({
        user_id: user.id,
        origin_label: payload.origin_label ?? null,
        dest_label: payload.dest_label ?? null,
        origin_lat: payload.origin.lat,
        origin_lon: payload.origin.lon,
        dest_lat: payload.destination.lat,
        dest_lon: payload.destination.lon,
        distance_m: route.distance_m,
        duration_s: fare.adjusted_duration_s,
        departure_time: departureTimeToUtcIso(payload.departure_time),
        price_min: fare.price_min,
        price_max: fare.price_max,
        breakdown: fare.breakdown,
        surcharges_json: fare.breakdown.surcharges,
        warnings: fare.warnings,
        route_geometry: route.geometry,
      })

      const response: EstimateResponseBody = {
        estimate_id: estimateId,
        price_min: fare.price_min,
        price_max: fare.price_max,
        breakdown: fare.breakdown,
        distance_km: fare.distance_km,
        duration_min: fare.duration_min,
        warnings: fare.warnings,
        route_geometry: route.geometry,
      }
      return jsonResponse(request, response, 200, dependencies.allowedOrigins)
    } catch (error) {
      return errorResponse(request, error, dependencies.allowedOrigins)
    }
  }
}
