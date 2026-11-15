import { parseClockTime, parseIsoDateTime } from './datetime.ts'
import { ConfigurationError, UpstreamInvalidResponseError, ValidationError } from './errors.ts'
import type {
  AirportSurchargeValue,
  AirportZone,
  Coordinates,
  EstimateRequestBody,
  GeocodeResult,
  LuggageSurchargeValue,
  NightSurchargeValue,
  SurchargeConfig,
  Surcharges,
  Tariffs,
  TrafficMultiplier,
} from './types.ts'

export const TUNISIA_MIN_LAT = 30.23
export const TUNISIA_MAX_LAT = 37.54
export const TUNISIA_MIN_LON = 7.49
export const TUNISIA_MAX_LON = 11.6
export const MIN_QUERY_LENGTH = 2
export const MAX_QUERY_LENGTH = 200
export const MAX_LABEL_LENGTH = 300
export const MAX_LUGGAGE_COUNT = 20
export const MAX_REQUEST_BYTES = 16_384

const ESTIMATE_KEYS = new Set([
  'origin',
  'destination',
  'departure_time',
  'force_night',
  'force_airport',
  'luggage_count',
  'origin_label',
  'dest_label',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireRecord(
  value: unknown,
  field: string,
  configuration = false,
): Record<string, unknown> {
  if (!isRecord(value)) {
    if (configuration) {
      throw new ConfigurationError()
    }
    throw new ValidationError(`Le champ « ${field} » est invalide.`)
  }
  return value
}

function requireNumber(
  value: unknown,
  field: string,
  configuration = false,
): number {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN

  if (!Number.isFinite(parsed)) {
    if (configuration) {
      throw new ConfigurationError()
    }
    throw new ValidationError(`Le champ « ${field} » doit être un nombre.`)
  }
  return parsed
}

function requireInteger(
  value: unknown,
  field: string,
  configuration = false,
): number {
  const parsed = requireNumber(value, field, configuration)
  if (!Number.isInteger(parsed)) {
    if (configuration) {
      throw new ConfigurationError()
    }
    throw new ValidationError(`Le champ « ${field} » doit être un entier.`)
  }
  return parsed
}

function requireBoolean(
  value: unknown,
  field: string,
  configuration = false,
): boolean {
  if (typeof value !== 'boolean') {
    if (configuration) {
      throw new ConfigurationError()
    }
    throw new ValidationError(`Le champ « ${field} » doit être un booléen.`)
  }
  return value
}

function requireString(
  value: unknown,
  field: string,
  configuration = false,
): string {
  if (typeof value !== 'string' || value.trim() === '') {
    if (configuration) {
      throw new ConfigurationError()
    }
    throw new ValidationError(`Le champ « ${field} » est requis.`)
  }
  return value.trim()
}

function optionalBoolean(value: unknown, field: string): boolean | null {
  if (value === undefined || value === null) {
    return null
  }
  return requireBoolean(value, field)
}

function optionalLabel(value: unknown, field: string): string | null {
  if (value === undefined || value === null) {
    return null
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`Le champ « ${field} » doit être un texte.`)
  }
  const trimmed = value.trim()
  if (trimmed === '') {
    return null
  }
  if (trimmed.length > MAX_LABEL_LENGTH) {
    throw new ValidationError(
      `Le champ « ${field} » ne doit pas dépasser ${MAX_LABEL_LENGTH} caractères.`,
    )
  }
  return trimmed
}

export function validateCoordinates(
  value: unknown,
  field: string,
): Coordinates {
  const record = requireRecord(value, field)
  const lat = requireNumber(record.lat, `${field}.lat`)
  const lon = requireNumber(record.lon, `${field}.lon`)

  if (
    lat < TUNISIA_MIN_LAT ||
    lat > TUNISIA_MAX_LAT ||
    lon < TUNISIA_MIN_LON ||
    lon > TUNISIA_MAX_LON
  ) {
    throw new ValidationError(
      `Le point « ${field} » doit se situer en Tunisie.`,
    )
  }

  return { lat, lon }
}

export function parseEstimateRequest(value: unknown): EstimateRequestBody {
  const record = requireRecord(value, 'body')
  for (const key of Object.keys(record)) {
    if (!ESTIMATE_KEYS.has(key)) {
      throw new ValidationError(`Champ inconnu : « ${key} ».`)
    }
  }

  const origin = validateCoordinates(record.origin, 'origin')
  const destination = validateCoordinates(record.destination, 'destination')
  if (origin.lat === destination.lat && origin.lon === destination.lon) {
    throw new ValidationError(
      'Le point de départ et la destination doivent être différents.',
    )
  }

  const departureTime = (() => {
    if (record.departure_time === undefined || record.departure_time === null) {
      return null
    }
    if (typeof record.departure_time !== 'string') {
      throw new ValidationError(
        'La date de départ doit être une chaîne ISO 8601.',
      )
    }
    const trimmed = record.departure_time.trim()
    parseIsoDateTime(trimmed)
    return trimmed
  })()

  const luggageValue = record.luggage_count ?? 0
  const luggageCount = requireInteger(luggageValue, 'luggage_count')
  if (luggageCount < 0 || luggageCount > MAX_LUGGAGE_COUNT) {
    throw new ValidationError(
      `Le nombre de bagages doit être compris entre 0 et ${MAX_LUGGAGE_COUNT}.`,
    )
  }

  return {
    origin,
    destination,
    departure_time: departureTime,
    force_night: optionalBoolean(record.force_night, 'force_night'),
    force_airport: optionalBoolean(record.force_airport, 'force_airport'),
    luggage_count: luggageCount,
    origin_label: optionalLabel(record.origin_label, 'origin_label'),
    dest_label: optionalLabel(record.dest_label, 'dest_label'),
  }
}

export function parseGeocodeQuery(value: string | null): string {
  const query = value?.trim() ?? ''
  if (query.length < MIN_QUERY_LENGTH) {
    throw new ValidationError(
      `La recherche doit contenir au moins ${MIN_QUERY_LENGTH} caractères.`,
    )
  }
  if (query.length > MAX_QUERY_LENGTH) {
    throw new ValidationError(
      `La recherche ne doit pas dépasser ${MAX_QUERY_LENGTH} caractères.`,
    )
  }
  return query
}

export type GeocodeRequest =
  | { readonly mode: 'search'; readonly query: string }
  | { readonly mode: 'reverse'; readonly coordinates: Coordinates }

export function parseGeocodeRequest(
  params: URLSearchParams,
): GeocodeRequest {
  const query = params.get('q')
  const lat = params.get('lat')
  const lon = params.get('lon')

  if (query !== null && (lat !== null || lon !== null)) {
    throw new ValidationError(
      'Utilisez soit « q », soit « lat » et « lon », pas les deux.',
    )
  }

  if (query !== null) {
    return { mode: 'search', query: parseGeocodeQuery(query) }
  }

  if (lat === null || lon === null) {
    throw new ValidationError(
      'Renseignez « q », ou « lat » et « lon » pour le géocodage inverse.',
    )
  }

  return {
    mode: 'reverse',
    coordinates: validateCoordinates({ lat, lon }, 'point'),
  }
}

function requireClockTime(value: unknown): string {
  if (typeof value !== 'string') {
    throw new ConfigurationError()
  }
  try {
    parseClockTime(value)
  } catch {
    throw new ConfigurationError()
  }
  return value
}

function requireNullableClockTime(value: unknown): string | null {
  if (value === null || value === undefined) {
    return null
  }
  return requireClockTime(value)
}

function parseTrafficMultipliers(value: unknown): readonly TrafficMultiplier[] {
  if (!Array.isArray(value)) {
    throw new ConfigurationError()
  }

  const periods = value.map((item): TrafficMultiplier => {
    const record = requireRecord(item, 'traffic_multiplier', true)
    const start = requireClockTime(record.start)
    const end = requireClockTime(record.end)
    const multiplier = requireNumber(record.multiplier, 'multiplier', true)
    if (
      parseClockTime(start) >= parseClockTime(end) ||
      multiplier < 1
    ) {
      throw new ConfigurationError()
    }
    return { start, end, multiplier }
  })

  const sorted = [...periods].sort(
    (left, right) => parseClockTime(left.start) - parseClockTime(right.start),
  )
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1]
    const current = sorted[index]
    if (
      previous !== undefined &&
      current !== undefined &&
      parseClockTime(current.start) < parseClockTime(previous.end)
    ) {
      throw new ConfigurationError()
    }
  }

  return periods
}

function parseNightValue(value: unknown): NightSurchargeValue {
  const record = requireRecord(value, 'night.value', true)
  const percentage =
    record.percentage === null || record.percentage === undefined
      ? null
      : requireNumber(record.percentage, 'percentage', true)
  const start = requireNullableClockTime(record.start)
  const end = requireNullableClockTime(record.end)

  if (
    (percentage === null && (start !== null || end !== null)) ||
    (percentage !== null && (start === null || end === null))
  ) {
    throw new ConfigurationError()
  }
  if (percentage !== null && percentage <= 0) {
    throw new ConfigurationError()
  }
  if (start !== null && end !== null && start === end) {
    throw new ConfigurationError()
  }

  return { percentage, start, end }
}

function parseAirportZones(value: unknown): readonly AirportZone[] {
  if (!Array.isArray(value)) {
    throw new ConfigurationError()
  }

  const zones = value.map((item): AirportZone => {
    const record = requireRecord(item, 'airport.zone', true)
    const name = requireString(record.name, 'name', true)
    const lat = requireNumber(record.lat, 'lat', true)
    const lon = requireNumber(record.lon, 'lon', true)
    const radius = requireNumber(record.radius_m, 'radius_m', true)
    if (
      lat < TUNISIA_MIN_LAT ||
      lat > TUNISIA_MAX_LAT ||
      lon < TUNISIA_MIN_LON ||
      lon > TUNISIA_MAX_LON ||
      radius <= 0
    ) {
      throw new ConfigurationError()
    }
    return { name, lat, lon, radius_m: radius }
  })

  const names = zones.map((zone) => zone.name.toLocaleLowerCase('fr-FR'))
  if (new Set(names).size !== names.length) {
    throw new ConfigurationError()
  }
  return zones
}

function parseSurchargeConfig<T>(
  value: unknown,
  parseValue: (raw: unknown) => T,
): SurchargeConfig<T> {
  const record = requireRecord(value, 'surcharge', true)
  return {
    enabled: requireBoolean(record.enabled, 'enabled', true),
    verified: requireBoolean(record.verified, 'verified', true),
    value: parseValue(record.value),
  }
}

function parseSurcharges(value: unknown): Surcharges {
  const record = requireRecord(value, 'surcharges', true)

  const night = parseSurchargeConfig(record.night, parseNightValue)
  const airport = parseSurchargeConfig(
    record.airport,
    (raw): AirportSurchargeValue => {
      const airportRecord = requireRecord(raw, 'airport.value', true)
      const amount =
        airportRecord.amount_millimes === null ||
        airportRecord.amount_millimes === undefined
          ? null
          : requireInteger(
              airportRecord.amount_millimes,
              'amount_millimes',
              true,
            )
      if (amount !== null && amount < 0) {
        throw new ConfigurationError()
      }
      return {
        amount_millimes: amount,
        zones: parseAirportZones(airportRecord.zones),
      }
    },
  )
  const luggage = parseSurchargeConfig(
    record.luggage,
    (raw): LuggageSurchargeValue => {
      const luggageRecord = requireRecord(raw, 'luggage.value', true)
      const amount =
        luggageRecord.amount_per_bag_millimes === null ||
        luggageRecord.amount_per_bag_millimes === undefined
          ? null
          : requireInteger(
              luggageRecord.amount_per_bag_millimes,
              'amount_per_bag_millimes',
              true,
            )
      if (amount !== null && amount < 0) {
        throw new ConfigurationError()
      }
      return { amount_per_bag_millimes: amount }
    },
  )

  return { night, airport, luggage }
}

export function parseTariffs(value: unknown): Tariffs {
  const record = requireRecord(value, 'tariffs', true)
  const currency = requireString(record.currency, 'currency', true)
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new ConfigurationError()
  }

  const lastUpdate = requireString(record.last_update, 'last_update', true)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(lastUpdate)) {
    throw new ConfigurationError()
  }

  const baseFare = requireInteger(
    record.base_fare_millimes,
    'base_fare_millimes',
    true,
  )
  const stepMillimes = requireInteger(
    record.step_millimes,
    'step_millimes',
    true,
  )
  const stepMeters = requireNumber(record.step_meters, 'step_meters', true)
  const rangeMin = requireNumber(
    record.range_factor_min,
    'range_factor_min',
    true,
  )
  const rangeMax = requireNumber(
    record.range_factor_max,
    'range_factor_max',
    true,
  )

  if (
    baseFare < 0 ||
    stepMillimes <= 0 ||
    stepMeters <= 0 ||
    rangeMin <= 0 ||
    rangeMax <= 0 ||
    rangeMin > rangeMax
  ) {
    throw new ConfigurationError()
  }

  const waitingPrice =
    record.waiting_millimes_per_step === null ||
    record.waiting_millimes_per_step === undefined
      ? null
      : requireInteger(
          record.waiting_millimes_per_step,
          'waiting_millimes_per_step',
          true,
        )
  const waitingStep =
    record.waiting_step_seconds === null ||
    record.waiting_step_seconds === undefined
      ? null
      : requireInteger(
          record.waiting_step_seconds,
          'waiting_step_seconds',
          true,
        )

  if (
    (waitingPrice === null) !== (waitingStep === null) ||
    (waitingPrice !== null && waitingPrice < 0) ||
    (waitingStep !== null && waitingStep <= 0)
  ) {
    throw new ConfigurationError()
  }

  return {
    currency,
    last_update: lastUpdate,
    base_fare_millimes: baseFare,
    step_millimes: stepMillimes,
    step_meters: stepMeters,
    waiting_millimes_per_step: waitingPrice,
    waiting_step_seconds: waitingStep,
    range_factor_min: rangeMin,
    range_factor_max: rangeMax,
    traffic_multipliers: parseTrafficMultipliers(record.traffic_multipliers),
    surcharges: parseSurcharges(record.surcharges),
  }
}

export function parseGeocodeResults(value: unknown): readonly GeocodeResult[] {
  if (!Array.isArray(value)) {
    throw new UpstreamInvalidResponseError('Réponse de géocodage invalide.')
  }

  const results: GeocodeResult[] = []
  for (const item of value) {
    if (!isRecord(item)) {
      throw new UpstreamInvalidResponseError('Réponse de géocodage invalide.')
    }
    const { label, lat, lon } = item
    if (
      typeof label !== 'string' ||
      label.trim() === '' ||
      typeof lat !== 'number' ||
      typeof lon !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon)
    ) {
      throw new UpstreamInvalidResponseError('Réponse de géocodage invalide.')
    }
    if (
      lat < TUNISIA_MIN_LAT ||
      lat > TUNISIA_MAX_LAT ||
      lon < TUNISIA_MIN_LON ||
      lon > TUNISIA_MAX_LON
    ) {
      continue
    }
    results.push({ label: label.trim(), lat, lon })
  }
  return results
}
