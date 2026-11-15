import type {
  Coordinates,
  EstimateRequest,
  EstimateResponse,
  FareBreakdown,
  GeocodeResult,
  HistoryEstimate,
  HistoryPageResult,
  HistoryStats,
  RouteGeometry,
  SaveTripInput,
  Surcharge,
  SurchargeConfig,
  Surcharges,
  Tariffs,
  TrafficMultiplier,
  TripRecord,
} from '../types/api'
import { isAbortError, ApiError } from './errors'
import {
  ensureSession,
  getAccessToken,
  getFunctionsUrl,
  getSupabaseClient,
  getSupabaseConfig,
} from './supabase'

export { ApiError, getErrorMessage } from './errors'

export const HISTORY_PAGE_SIZE = 10

const POSTGRES_INTEGER_MAX = 2_147_483_647

const HISTORY_COLUMNS =
  'id,created_at,origin_label,dest_label,origin_lat,origin_lon,dest_lat,dest_lon,distance_m,duration_s,departure_time,price_min,price_max,breakdown,warnings,route_geometry'
const TRIP_COLUMNS =
  'id,estimate_id,actual_price_millimes,actual_duration_s,notes,created_at'

type HistoryEstimateRow = Omit<HistoryEstimate, 'trip'>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalidResponse(): ApiError {
  return new ApiError(
    'La réponse reçue est invalide. Actualisez la page, puis réessayez.',
    502,
    'invalid_response',
  )
}

function toRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw invalidResponse()
  }
  return value
}

function toArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    throw invalidResponse()
  }
  return value
}

function toStringValue(value: unknown): string {
  if (typeof value !== 'string') {
    throw invalidResponse()
  }
  return value
}

function toNonEmptyString(value: unknown): string {
  const text = toStringValue(value).trim()
  if (!text) {
    throw invalidResponse()
  }
  return text
}

function toNullableString(value: unknown): string | null {
  if (value === null) {
    return null
  }
  return toStringValue(value)
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

function toNumber(value: unknown): number {
  const parsed = toFiniteNumber(value)
  if (parsed === null) {
    throw invalidResponse()
  }
  return parsed
}

function toNonNegativeNumber(value: unknown): number {
  const parsed = toNumber(value)
  if (parsed < 0) {
    throw invalidResponse()
  }
  return parsed
}

function toNullableNumber(value: unknown): number | null {
  if (value === null) {
    return null
  }
  return toNumber(value)
}

function toInteger(value: unknown, minimum = 0): number {
  const parsed = toFiniteNumber(value)
  if (parsed === null || !Number.isSafeInteger(parsed) || parsed < minimum) {
    throw invalidResponse()
  }
  return parsed
}

function toNullableInteger(value: unknown, minimum = 0): number | null {
  if (value === null) {
    return null
  }
  return toInteger(value, minimum)
}

function toBoolean(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw invalidResponse()
  }
  return value
}

function toWarnings(value: unknown): string[] {
  return toArray(value).map((warning) => toStringValue(warning))
}

function parseTrafficMultipliers(value: unknown): TrafficMultiplier[] {
  return toArray(value).map((item) => {
    const row = toRecord(item)
    return {
      start: toNonEmptyString(row.start),
      end: toNonEmptyString(row.end),
      multiplier: toNonNegativeNumber(row.multiplier),
    }
  })
}

function parseNightValue(value: unknown) {
  const row = toRecord(value)
  return {
    percentage: toNullableNumber(row.percentage),
    start: toNullableString(row.start),
    end: toNullableString(row.end),
  }
}

function parseAirportZones(value: unknown) {
  return toArray(value).map((item) => {
    const row = toRecord(item)
    return {
      name: toNonEmptyString(row.name),
      lat: toNumber(row.lat),
      lon: toNumber(row.lon),
      radius_m: toNumber(row.radius_m),
    }
  })
}

function parseAirportValue(value: unknown) {
  const row = toRecord(value)
  return {
    amount_millimes: toNullableInteger(row.amount_millimes),
    zones: parseAirportZones(row.zones),
  }
}

function parseLuggageValue(value: unknown) {
  const row = toRecord(value)
  return {
    amount_per_bag_millimes: toNullableInteger(row.amount_per_bag_millimes),
  }
}

function parseSurchargeConfig<T>(
  value: unknown,
  parseValue: (raw: unknown) => T,
): SurchargeConfig<T> {
  const row = toRecord(value)
  return {
    enabled: toBoolean(row.enabled),
    verified: toBoolean(row.verified),
    value: parseValue(row.value),
  }
}

function parseSurcharges(value: unknown): Surcharges {
  const row = toRecord(value)
  return {
    night: parseSurchargeConfig(row.night, parseNightValue),
    airport: parseSurchargeConfig(row.airport, parseAirportValue),
    luggage: parseSurchargeConfig(row.luggage, parseLuggageValue),
  }
}

function parseTariffsRow(value: unknown): Tariffs {
  const row = toRecord(value)
  return {
    currency: toNonEmptyString(row.currency),
    last_update: toNonEmptyString(row.last_update),
    base_fare_millimes: toInteger(row.base_fare_millimes),
    step_millimes: toInteger(row.step_millimes, 1),
    step_meters: toInteger(row.step_meters, 1),
    waiting_millimes_per_step: toNullableInteger(row.waiting_millimes_per_step),
    waiting_step_seconds: toNullableInteger(row.waiting_step_seconds, 1),
    range_factor_min: toNonNegativeNumber(row.range_factor_min),
    range_factor_max: toNonNegativeNumber(row.range_factor_max),
    traffic_multipliers: parseTrafficMultipliers(row.traffic_multipliers),
    surcharges: parseSurcharges(row.surcharges),
  }
}

function parseGeocodeResults(value: unknown): GeocodeResult[] {
  return toArray(value).map((item) => {
    const row = toRecord(item)
    return {
      label: toNonEmptyString(row.label),
      lat: toNumber(row.lat),
      lon: toNumber(row.lon),
    }
  })
}

function parseSurchargeLine(value: unknown): Surcharge {
  const row = toRecord(value)
  return {
    label: toNonEmptyString(row.label),
    amount_millimes: toInteger(row.amount_millimes),
  }
}

function parseBreakdown(value: unknown): FareBreakdown {
  const row = toRecord(value)
  return {
    base_fare: toInteger(row.base_fare),
    distance_part: toInteger(row.distance_part),
    waiting_part: toInteger(row.waiting_part),
    surcharges: toArray(row.surcharges).map(parseSurchargeLine),
    total: toInteger(row.total),
  }
}

function parseRouteGeometry(value: unknown): RouteGeometry {
  const row = toRecord(value)
  if (row.type !== 'LineString') {
    throw invalidResponse()
  }

  const coordinates = toArray(row.coordinates)
  if (coordinates.length < 2) {
    throw invalidResponse()
  }

  const parsed: [number, number][] = coordinates.map((point) => {
    const pair = toArray(point)
    const lon = toNumber(pair[0])
    const lat = toNumber(pair[1])
    return [lon, lat]
  })

  return { type: 'LineString', coordinates: parsed }
}

function parseEstimateResponse(value: unknown): EstimateResponse {
  const row = toRecord(value)
  const priceMin = toInteger(row.price_min)
  const priceMax = toInteger(row.price_max)

  if (priceMin > priceMax) {
    throw invalidResponse()
  }

  return {
    estimate_id: toNonEmptyString(row.estimate_id),
    price_min: priceMin,
    price_max: priceMax,
    breakdown: parseBreakdown(row.breakdown),
    distance_km: toNonNegativeNumber(row.distance_km),
    duration_min: toNonNegativeNumber(row.duration_min),
    warnings: toWarnings(row.warnings),
    route_geometry: parseRouteGeometry(row.route_geometry),
  }
}

function parseHistoryEstimate(value: unknown): HistoryEstimateRow {
  const row = toRecord(value)
  return {
    id: toNonEmptyString(row.id),
    created_at: toNonEmptyString(row.created_at),
    origin_label: toNullableString(row.origin_label),
    dest_label: toNullableString(row.dest_label),
    origin_lat: toNumber(row.origin_lat),
    origin_lon: toNumber(row.origin_lon),
    dest_lat: toNumber(row.dest_lat),
    dest_lon: toNumber(row.dest_lon),
    distance_m: toNonNegativeNumber(row.distance_m),
    duration_s: toNonNegativeNumber(row.duration_s),
    departure_time: toNullableString(row.departure_time),
    price_min: toInteger(row.price_min),
    price_max: toInteger(row.price_max),
    breakdown: parseBreakdown(row.breakdown),
    warnings: toWarnings(row.warnings),
    route_geometry: parseRouteGeometry(row.route_geometry),
  }
}

function parseTripRecord(value: unknown): TripRecord {
  const row = toRecord(value)
  return {
    id: toNonEmptyString(row.id),
    estimate_id: toNonEmptyString(row.estimate_id),
    actual_price_millimes: toInteger(row.actual_price_millimes, 1),
    actual_duration_s: toNullableInteger(row.actual_duration_s, 1),
    notes: toNullableString(row.notes),
    created_at: toNonEmptyString(row.created_at),
  }
}

function mapDatabaseError(error: unknown): ApiError {
  const details: Record<string, unknown> = isRecord(error) ? error : {}
  const code = typeof details.code === 'string' ? details.code : null
  const message = typeof details.message === 'string' ? details.message : ''

  if (code === '23505') {
    return new ApiError(
      'Un prix réel est déjà enregistré pour cette estimation.',
      409,
      code,
    )
  }
  if (code === '23503') {
    return new ApiError(
      "Cette estimation n'existe plus ou ne vous appartient pas.",
      404,
      code,
    )
  }
  if (code === '42501' || /permission denied/i.test(message)) {
    return new ApiError(
      'Accès refusé à cette donnée. Rechargez la page, puis réessayez.',
      403,
      code ?? 'permission_denied',
    )
  }
  if (
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    /jwt|refresh token/i.test(message)
  ) {
    return new ApiError(
      'Votre session a expiré. Rechargez la page pour continuer.',
      401,
      code ?? 'session_expired',
    )
  }
  if (code === 'PGRST116') {
    return new ApiError('Cet élément est introuvable.', 404, code)
  }
  if (code === 'PGRST202') {
    return new ApiError(
      "L'agrégation de l'historique n'est pas installée sur ce projet Supabase.",
      503,
      code,
    )
  }
  return new ApiError(
    'Impossible de récupérer les données. Réessayez dans un instant.',
    null,
    code ?? 'supabase_error',
  )
}

async function execute<T>(operation: () => PromiseLike<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (isAbortError(error) || error instanceof ApiError) {
      throw error
    }
    throw new ApiError(
      'Impossible de joindre Supabase. Vérifiez votre connexion, puis réessayez.',
      null,
      'network_error',
    )
  }
}

interface EdgeCallOptions {
  method: 'GET' | 'POST'
  query?: string
  body?: unknown
  signal?: AbortSignal
}

async function callFunction(
  functionName: 'geocode' | 'estimate',
  options: EdgeCallOptions,
): Promise<unknown> {
  const config = getSupabaseConfig()
  const accessToken = await getAccessToken()
  const headers: Record<string, string> = {
    Accept: 'application/json',
    apikey: config.anonKey,
    Authorization: `Bearer ${accessToken}`,
  }

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  try {
    response = await fetch(
      `${getFunctionsUrl(functionName)}${options.query ? `?${options.query}` : ''}`,
      {
        method: options.method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: options.signal,
      },
    )
  } catch (error) {
    if (isAbortError(error)) {
      throw error
    }
    throw new ApiError(
      'Impossible de joindre le service TaxiPrix. Vérifiez votre connexion, puis réessayez.',
      null,
      'network_error',
    )
  }

  if (!response.ok) {
    throw await buildResponseError(response)
  }

  try {
    return (await response.json()) as unknown
  } catch {
    throw new ApiError(
      'La réponse du service est illisible. Réessayez dans un instant.',
      response.status,
      'invalid_response',
    )
  }
}

async function buildResponseError(response: Response): Promise<ApiError> {
  const fallback =
    response.status === 401
      ? 'Votre session a expiré. Rechargez la page pour continuer.'
      : response.status === 429
        ? 'Trop de requêtes. Patientez un instant avant de réessayer.'
        : response.status >= 500
          ? 'Le service est momentanément indisponible. Réessayez dans un instant.'
          : `Le service a répondu avec le statut ${response.status}.`

  try {
    const payload: unknown = await response.json()
    if (isRecord(payload)) {
      const detail =
        typeof payload.detail === 'string' ? payload.detail : fallback
      const code = typeof payload.code === 'string' ? payload.code : null
      return new ApiError(detail, response.status, code)
    }
  } catch {
    // The fallback message below covers non-JSON error responses.
  }

  return new ApiError(fallback, response.status, null)
}

export function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({ q: query })

  return callFunction('geocode', {
    method: 'GET',
    query: params.toString(),
    signal,
  }).then(parseGeocodeResults)
}

export function reverseGeocode(
  coordinates: Coordinates,
  signal?: AbortSignal,
): Promise<GeocodeResult | null> {
  const params = new URLSearchParams({
    lat: String(coordinates.lat),
    lon: String(coordinates.lon),
  })

  return callFunction('geocode', {
    method: 'GET',
    query: params.toString(),
    signal,
  })
    .then(parseGeocodeResults)
    .then((results) => results[0] ?? null)
}

export function createEstimate(
  payload: EstimateRequest,
): Promise<EstimateResponse> {
  return callFunction('estimate', {
    method: 'POST',
    body: {
      origin: payload.origin,
      destination: payload.destination,
      departure_time: payload.departure_time ?? null,
      force_night: payload.force_night_surcharge ?? null,
      force_airport: payload.force_airport_surcharge ?? null,
      luggage_count: payload.luggage_count ?? 0,
      origin_label: payload.origin_label ?? null,
      dest_label: payload.dest_label ?? null,
    },
  }).then(parseEstimateResponse)
}

export async function getTariffs(signal?: AbortSignal): Promise<Tariffs> {
  const client = getSupabaseClient()
  await ensureSession()
  signal?.throwIfAborted()

  const result = await execute(() =>
    client
      .from('tariffs')
      .select(
        'currency,last_update,base_fare_millimes,step_millimes,step_meters,waiting_millimes_per_step,waiting_step_seconds,range_factor_min,range_factor_max,traffic_multipliers,surcharges',
      )
      .eq('active', true)
      .maybeSingle(),
  )
  signal?.throwIfAborted()

  if (result.error !== null) {
    throw mapDatabaseError(result.error)
  }

  if (result.data === null) {
    throw new ApiError(
      "Aucun barème tarifaire actif n'est configuré sur ce projet Supabase.",
      404,
      'tariffs_not_configured',
    )
  }

  return parseTariffsRow(result.data)
}

function buildSearchFilter(search: string): string | null {
  const cleaned = search
    .replace(/[%,()*"\\:.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)

  if (!cleaned) {
    return null
  }

  return `origin_label.ilike.%${cleaned}%,dest_label.ilike.%${cleaned}%`
}

export async function getHistory(
  page: number,
  search = '',
): Promise<HistoryPageResult> {
  const safePage =
    Number.isFinite(page) && page > 0 ? Math.trunc(page) : 1
  const client = getSupabaseClient()
  await ensureSession()

  let query = client
    .from('estimates')
    .select(HISTORY_COLUMNS, { count: 'exact' })
  const searchFilter = buildSearchFilter(search)
  if (searchFilter !== null) {
    query = query.or(searchFilter)
  }

  const from = (safePage - 1) * HISTORY_PAGE_SIZE
  const result = await execute(() =>
    query
      .order('created_at', { ascending: false })
      .range(from, from + HISTORY_PAGE_SIZE - 1),
  )

  if (result.error !== null) {
    throw mapDatabaseError(result.error)
  }

  const payload: unknown = result.data
  const rows = Array.isArray(payload) ? payload : []
  const estimates = rows.map(parseHistoryEstimate)

  let trips: TripRecord[] = []
  const estimateIds = estimates.map((estimate) => estimate.id)

  if (estimateIds.length > 0) {
    const tripResult = await execute(() =>
      client
        .from('trips')
        .select(TRIP_COLUMNS)
        .in('estimate_id', estimateIds),
    )

    if (tripResult.error !== null) {
      throw mapDatabaseError(tripResult.error)
    }

    const tripPayload: unknown = tripResult.data
    trips = Array.isArray(tripPayload)
      ? tripPayload.map(parseTripRecord)
      : []
  }

  const tripsByEstimate = new Map(
    trips.map((trip) => [trip.estimate_id, trip]),
  )

  return {
    items: estimates.map((estimate) => ({
      ...estimate,
      trip: tripsByEstimate.get(estimate.id) ?? null,
    })),
    total: result.count ?? estimates.length,
    page: safePage,
    pageSize: HISTORY_PAGE_SIZE,
  }
}

export async function getHistoryStats(): Promise<HistoryStats> {
  const client = getSupabaseClient()
  await ensureSession()

  const result = await execute(() => client.rpc('get_user_history_stats'))

  if (result.error !== null) {
    throw mapDatabaseError(result.error)
  }

  const payload: unknown = result.data
  const rowValue = Array.isArray(payload) ? payload[0] : payload

  if (!isRecord(rowValue)) {
    return {
      estimates_count: 0,
      trips_count: 0,
      average_actual_price_millimes: null,
      total_distance_m: 0,
    }
  }

  const estimatesCount = toFiniteNumber(rowValue.estimates_count)
  const tripsCount = toFiniteNumber(rowValue.trips_count)
  const averagePrice = toFiniteNumber(rowValue.average_actual_price)
  const totalDistance = toFiniteNumber(rowValue.total_distance_m)

  return {
    estimates_count:
      estimatesCount === null ? 0 : Math.max(0, Math.trunc(estimatesCount)),
    trips_count: tripsCount === null ? 0 : Math.max(0, Math.trunc(tripsCount)),
    average_actual_price_millimes:
      averagePrice === null ? null : Math.max(0, averagePrice),
    total_distance_m:
      totalDistance === null ? 0 : Math.max(0, totalDistance),
  }
}

export async function saveTrip(input: SaveTripInput): Promise<TripRecord> {
  if (
    !Number.isSafeInteger(input.actualPriceMillimes) ||
    input.actualPriceMillimes <= 0 ||
    input.actualPriceMillimes > POSTGRES_INTEGER_MAX
  ) {
    throw new ApiError(
      'Le prix réel doit être un montant positif en millimes.',
      422,
      'invalid_actual_price',
    )
  }

  if (
    input.actualDurationS !== undefined &&
    input.actualDurationS !== null &&
    (!Number.isSafeInteger(input.actualDurationS) ||
      input.actualDurationS <= 0)
  ) {
    throw new ApiError(
      'La durée réelle doit être une durée positive en secondes.',
      422,
      'invalid_actual_duration',
    )
  }

  const notes = input.notes?.trim() ?? ''
  if (notes.length > 1000) {
    throw new ApiError(
      'Les notes ne peuvent pas dépasser 1 000 caractères.',
      422,
      'invalid_notes',
    )
  }

  const client = getSupabaseClient()
  await ensureSession()

  const estimateResult = await execute(() =>
    client
      .from('estimates')
      .select('id')
      .eq('id', input.estimateId)
      .maybeSingle(),
  )

  if (estimateResult.error !== null) {
    throw mapDatabaseError(estimateResult.error)
  }
  if (estimateResult.data === null) {
    throw new ApiError(
      'Cette estimation est introuvable. Elle a peut-être été supprimée.',
      404,
      'estimate_not_found',
    )
  }

  const existingResult = await execute(() =>
    client
      .from('trips')
      .select('id')
      .eq('estimate_id', input.estimateId)
      .maybeSingle(),
  )

  if (existingResult.error !== null) {
    throw mapDatabaseError(existingResult.error)
  }
  if (existingResult.data !== null) {
    throw new ApiError(
      'Un prix réel est déjà enregistré pour cette estimation.',
      409,
      'trip_already_saved',
    )
  }

  const insertResult = await execute(() =>
    client
      .from('trips')
      .insert({
        estimate_id: input.estimateId,
        actual_price_millimes: input.actualPriceMillimes,
        actual_duration_s: input.actualDurationS ?? null,
        notes: notes === '' ? null : notes,
      })
      .select(TRIP_COLUMNS)
      .single(),
  )

  if (insertResult.error !== null) {
    throw mapDatabaseError(insertResult.error)
  }
  if (insertResult.data === null) {
    throw new ApiError(
      "Le trajet n'a pas pu être enregistré. Réessayez dans un instant.",
      502,
      'trip_not_saved',
    )
  }

  return parseTripRecord(insertResult.data)
}

export async function deleteEstimate(estimateId: string): Promise<void> {
  const client = getSupabaseClient()
  await ensureSession()

  const result = await execute(() =>
    client.from('estimates').delete().eq('id', estimateId),
  )

  if (result.error !== null) {
    throw mapDatabaseError(result.error)
  }
}
