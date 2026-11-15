import {
  ConfigurationError,
  RouteNotFoundError,
  UpstreamAuthenticationError,
  UpstreamInvalidResponseError,
  UpstreamQuotaError,
  UpstreamTimeoutError,
  UpstreamUnavailableError,
} from './errors.ts'
import { isRecord } from './records.ts'
import type {
  Coordinates,
  GeocodeResult,
  RouteGeometry,
} from './types.ts'
import { parseGeocodeResults } from './validation.ts'

export const ORS_TIMEOUT_MS = 10_000
export const ORS_GEOCODE_URL = 'https://api.openrouteservice.org/geocode/search'
export const ORS_REVERSE_GEOCODE_URL =
  'https://api.openrouteservice.org/geocode/reverse'
export const ORS_DIRECTIONS_URL =
  'https://api.openrouteservice.org/v2/directions/driving-car/geojson'
export const ORS_GEOCODE_LIMIT = 5
export const ORS_REVERSE_GEOCODE_LIMIT = 1
export const MAX_ROUTE_GEOMETRY_POINTS = 20_000

export interface RouteResult {
  readonly distance_m: number
  readonly duration_s: number
  readonly geometry: RouteGeometry
}

export interface OrsClient {
  geocode(query: string): Promise<readonly GeocodeResult[]>
  reverse(coordinates: Coordinates): Promise<readonly GeocodeResult[]>
  route(origin: Coordinates, destination: Coordinates): Promise<RouteResult>
}

type FetchLike = typeof fetch
type ServiceKind = 'geocoding' | 'routing'

interface ServiceMessages {
  readonly notConfigured: string
  readonly timeout: string
  readonly unavailable: string
  readonly refused: string
  readonly quota: string
  readonly accessDenied: string
  readonly authentication: string
  readonly invalidResponse: string
}

const MESSAGES: Readonly<Record<ServiceKind, ServiceMessages>> = {
  geocoding: {
    notConfigured:
      "Le service de géocodage n'est pas configuré. Renseignez le secret ORS_API_KEY.",
    timeout:
      "Le service de géocodage n'a pas répondu dans les 10 secondes. Veuillez réessayer.",
    unavailable: 'Le service de géocodage est temporairement indisponible.',
    refused: 'Le service de géocodage a refusé la requête.',
    quota:
      'Le quota du service de géocodage est dépassé. Veuillez réessayer plus tard.',
    accessDenied:
      "L'accès au service de géocodage est refusé ou son quota est dépassé. " +
      'Vérifiez la clé ORS_API_KEY et le quota du compte.',
    authentication:
      'La clé API du service de géocodage est invalide ou non autorisée.',
    invalidResponse:
      'Le service de géocodage a renvoyé une réponse invalide.',
  },
  routing: {
    notConfigured:
      "Le service d'itinéraire n'est pas configuré. Renseignez le secret ORS_API_KEY.",
    timeout:
      "Le service d'itinéraire n'a pas répondu dans les 10 secondes. Veuillez réessayer.",
    unavailable: "Le service d'itinéraire est temporairement indisponible.",
    refused: "Le service d'itinéraire a refusé la requête.",
    quota:
      "Le quota du service d'itinéraire est dépassé. Veuillez réessayer plus tard.",
    accessDenied:
      "L'accès au service d'itinéraire est refusé ou son quota est dépassé. " +
      'Vérifiez la clé ORS_API_KEY et le quota du compte.',
    authentication:
      'La clé API du service d’itinéraire est invalide ou non autorisée.',
    invalidResponse:
      "Le service d'itinéraire a renvoyé une réponse invalide.",
  },
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  )
}

async function requestJson(
  url: string,
  init: RequestInit,
  kind: ServiceKind,
  fetchImpl: FetchLike,
): Promise<unknown> {
  const messages = MESSAGES[kind]

  let response: Response
  try {
    response = await fetchImpl(url, {
      ...init,
      signal: AbortSignal.timeout(ORS_TIMEOUT_MS),
    })
  } catch (error) {
    if (isAbortError(error)) {
      throw new UpstreamTimeoutError(messages.timeout)
    }
    throw new UpstreamUnavailableError(messages.unavailable)
  }

  if (response.status === 404 && kind === 'routing') {
    throw new RouteNotFoundError()
  }
  if (response.status === 401) {
    throw new UpstreamAuthenticationError(messages.authentication)
  }
  if (response.status === 403) {
    throw new UpstreamQuotaError(messages.accessDenied)
  }
  if (response.status === 429) {
    throw new UpstreamQuotaError(messages.quota)
  }
  if (response.status >= 500) {
    throw new UpstreamUnavailableError(messages.unavailable)
  }
  if (response.status >= 400) {
    throw new UpstreamUnavailableError(messages.refused)
  }

  try {
    return (await response.json()) as unknown
  } catch {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
}

function parseGeocodePayload(
  payload: unknown,
  kind: ServiceKind,
): readonly GeocodeResult[] {
  const messages = MESSAGES[kind]
  if (!isRecord(payload) || !Array.isArray(payload.features)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }

  const raw: GeocodeResult[] = []
  for (const feature of payload.features) {
    if (!isRecord(feature)) {
      throw new UpstreamInvalidResponseError(messages.invalidResponse)
    }
    const properties = feature.properties
    const geometry = feature.geometry
    if (
      !isRecord(properties) ||
      !isRecord(geometry) ||
      !Array.isArray(geometry.coordinates)
    ) {
      throw new UpstreamInvalidResponseError(messages.invalidResponse)
    }
    const coordinates = geometry.coordinates
    const lon = coordinates[0]
    const lat = coordinates[1]
    if (typeof lon !== 'number' || typeof lat !== 'number') {
      throw new UpstreamInvalidResponseError(messages.invalidResponse)
    }
    const label =
      typeof properties.label === 'string'
        ? properties.label
        : typeof properties.name === 'string'
          ? properties.name
          : ''
    raw.push({ label, lat, lon })
  }

  return parseGeocodeResults(raw)
}

function parseDirectionsPayload(payload: unknown): RouteResult {
  const messages = MESSAGES.routing
  if (!isRecord(payload) || !Array.isArray(payload.features)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  if (payload.features.length === 0) {
    throw new RouteNotFoundError()
  }

  const feature = payload.features[0]
  if (!isRecord(feature)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  const properties = feature.properties
  const geometry = feature.geometry
  if (!isRecord(properties) || !isRecord(geometry)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  const summary = properties.summary
  if (!isRecord(summary)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  const distance = summary.distance
  const duration = summary.duration
  if (
    typeof distance !== 'number' ||
    typeof duration !== 'number' ||
    !Number.isFinite(distance) ||
    !Number.isFinite(duration) ||
    distance <= 0 ||
    duration <= 0
  ) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  if (geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates)) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }
  if (geometry.coordinates.length > MAX_ROUTE_GEOMETRY_POINTS) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }

  const coordinates: [number, number][] = []
  for (const point of geometry.coordinates) {
    if (
      !Array.isArray(point) ||
      typeof point[0] !== 'number' ||
      typeof point[1] !== 'number' ||
      !Number.isFinite(point[0]) ||
      !Number.isFinite(point[1])
    ) {
      throw new UpstreamInvalidResponseError(messages.invalidResponse)
    }
    coordinates.push([point[0], point[1]])
  }
  if (coordinates.length < 2) {
    throw new UpstreamInvalidResponseError(messages.invalidResponse)
  }

  return {
    distance_m: distance,
    duration_s: duration,
    geometry: { type: 'LineString', coordinates },
  }
}

export function createOrsClient(
  apiKeyValue: string | null | undefined,
  fetchImpl: FetchLike = fetch,
): OrsClient {
  const apiKey =
    apiKeyValue === null || apiKeyValue === undefined
      ? null
      : apiKeyValue.trim() || null

  function requireApiKey(kind: ServiceKind): string {
    if (apiKey === null) {
      throw new ConfigurationError(
        MESSAGES[kind].notConfigured,
        'ors_configuration_error',
      )
    }
    return apiKey
  }

  return {
    async geocode(query: string): Promise<readonly GeocodeResult[]> {
      const key = requireApiKey('geocoding')
      const url = new URL(ORS_GEOCODE_URL)
      url.searchParams.set('text', query)
      url.searchParams.set('boundary.country', 'TN')
      url.searchParams.set('size', String(ORS_GEOCODE_LIMIT))
      url.searchParams.set('lang', 'fr')

      const payload = await requestJson(
        url.toString(),
        {
          method: 'GET',
          headers: {
            Authorization: key,
            Accept: 'application/geo+json, application/json',
          },
        },
        'geocoding',
        fetchImpl,
      )
      return parseGeocodePayload(payload, 'geocoding')
    },

    async reverse(
      coordinates: Coordinates,
    ): Promise<readonly GeocodeResult[]> {
      const key = requireApiKey('geocoding')
      const url = new URL(ORS_REVERSE_GEOCODE_URL)
      url.searchParams.set('point.lat', String(coordinates.lat))
      url.searchParams.set('point.lon', String(coordinates.lon))
      url.searchParams.set('boundary.country', 'TN')
      url.searchParams.set('size', String(ORS_REVERSE_GEOCODE_LIMIT))
      url.searchParams.set('lang', 'fr')

      const payload = await requestJson(
        url.toString(),
        {
          method: 'GET',
          headers: {
            Authorization: key,
            Accept: 'application/geo+json, application/json',
          },
        },
        'geocoding',
        fetchImpl,
      )
      return parseGeocodePayload(payload, 'geocoding')
    },

    async route(
      origin: Coordinates,
      destination: Coordinates,
    ): Promise<RouteResult> {
      const key = requireApiKey('routing')
      const payload = await requestJson(
        ORS_DIRECTIONS_URL,
        {
          method: 'POST',
          headers: {
            Authorization: key,
            'Content-Type': 'application/json',
            Accept: 'application/geo+json, application/json',
          },
          body: JSON.stringify({
            coordinates: [
              [origin.lon, origin.lat],
              [destination.lon, destination.lat],
            ],
            instructions: false,
          }),
        },
        'routing',
        fetchImpl,
      )
      return parseDirectionsPayload(payload)
    },
  }
}
