import { formatClockTime, isTimeInPeriod, parseClockTime, tunisLocalSeconds } from './datetime.ts'
import {
  ConfigurationError,
  ValidationError,
} from './errors.ts'
import type {
  AirportZone,
  Coordinates,
  FareBreakdown,
  FareEstimateResult,
  FareOptions,
  NightSurchargeValue,
  SurchargeLine,
  Tariffs,
  TrafficMultiplier,
} from './types.ts'

const EARTH_RADIUS_M = 6_371_000
const PERCENT_DIVISOR = 100n
const MILLIMES_PER_TND = 1000n
const SECONDS_PER_MINUTE = 60n
const TRAFFIC_LIMITATION =
  "Le trafic en temps réel n'est pas disponible via OpenRouteService."

interface DecimalParts {
  readonly coefficient: bigint
  readonly scale: number
}

interface TrafficAdjustment {
  readonly adjustedDurationS: number
  readonly durationMin: number
  readonly warning: string
}

function pow10(exponent: number): bigint {
  if (!Number.isInteger(exponent) || exponent < 0) {
    throw new ConfigurationError()
  }
  return 10n ** BigInt(exponent)
}

function parseDecimal(value: number | string): DecimalParts {
  const text = typeof value === 'number' ? value.toString() : value.trim()
  const scientific = /^(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text)

  if (scientific !== null) {
    const integerPart = scientific[1] ?? '0'
    const fractionPart = scientific[2] ?? ''
    const exponent = Number(scientific[3] ?? '0')
    const digits = `${integerPart}${fractionPart}`
    const coefficient = BigInt(digits)
    const scale = fractionPart.length - exponent
    if (scale < 0) {
      return {
        coefficient: coefficient * pow10(-scale),
        scale: 0,
      }
    }
    return { coefficient, scale }
  }

  const plain = /^(\d+)(?:\.(\d+))?$/.exec(text)
  if (plain === null) {
    throw new ValidationError('Un montant tarifaire est invalide.')
  }

  const integerPart = plain[1] ?? '0'
  const fractionPart = plain[2] ?? ''
  return {
    coefficient: BigInt(`${integerPart}${fractionPart}`),
    scale: fractionPart.length,
  }
}

function roundHalfUpFraction(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new ValidationError('Un montant tarifaire est invalide.')
  }
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  return remainder * 2n >= denominator ? quotient + 1n : quotient
}

function roundHalfEvenFraction(
  numerator: bigint,
  denominator: bigint,
): bigint {
  if (numerator < 0n || denominator <= 0n) {
    throw new ValidationError('Un montant tarifaire est invalide.')
  }
  const quotient = numerator / denominator
  const remainder = numerator % denominator
  const doubled = remainder * 2n

  if (doubled < denominator) {
    return quotient
  }
  if (doubled > denominator) {
    return quotient + 1n
  }
  return quotient % 2n === 0n ? quotient : quotient + 1n
}

function roundDecimalToScale(value: DecimalParts, scale: number): number {
  const targetScale = Math.max(scale, 0)
  const numerator =
    targetScale >= value.scale
      ? value.coefficient * pow10(targetScale - value.scale)
      : value.coefficient
  const denominator =
    targetScale >= value.scale ? 1n : pow10(value.scale - targetScale)
  const rounded = roundHalfEvenFraction(numerator, denominator)
  return Number(rounded) / Number(pow10(targetScale))
}

function distancePartMillimes(
  distanceM: number,
  stepMeters: number,
  stepMillimes: number,
): number {
  const distance = parseDecimal(distanceM)
  const step = parseDecimal(stepMeters)
  const numerator =
    distance.coefficient * pow10(step.scale) * BigInt(stepMillimes)
  const denominator = pow10(distance.scale) * step.coefficient
  return Number(roundHalfUpFraction(numerator, denominator))
}

function durationMinutesOffPeak(durationS: number): number {
  const duration = parseDecimal(durationS)
  const hundredths = roundHalfEvenFraction(
    duration.coefficient * 100n,
    pow10(duration.scale) * SECONDS_PER_MINUTE,
  )
  return Number(hundredths) / 100
}

function adjustedDurationThousandths(
  durationS: number,
  multiplier: number,
): bigint {
  const duration = parseDecimal(durationS)
  const factor = parseDecimal(multiplier)
  const numerator =
    duration.coefficient * factor.coefficient * MILLIMES_PER_TND
  const denominator = pow10(duration.scale + factor.scale)
  return roundHalfEvenFraction(numerator, denominator)
}

function trafficIncreasePercent(multiplier: number): number {
  const factor = parseDecimal(multiplier)
  const deltaCoefficient = factor.coefficient - pow10(factor.scale)
  if (deltaCoefficient < 0n) {
    throw new ConfigurationError()
  }
  const percent = roundHalfEvenFraction(
    deltaCoefficient * PERCENT_DIVISOR,
    pow10(factor.scale),
  )
  return Number(percent)
}

function findTrafficPeriod(
  localSeconds: number,
  multipliers: readonly TrafficMultiplier[],
): TrafficMultiplier | null {
  for (const period of multipliers) {
    if (
      isTimeInPeriod(
        localSeconds,
        parseClockTime(period.start),
        parseClockTime(period.end),
      )
    ) {
      return period
    }
  }
  return null
}

function applyTraffic(
  durationS: number,
  departureTime: string | null | undefined,
  tariffs: Tariffs,
  now: Date,
): TrafficAdjustment {
  const localSeconds = tunisLocalSeconds(departureTime, now)
  const period = findTrafficPeriod(localSeconds, tariffs.traffic_multipliers)

  if (period === null) {
    const duration = parseDecimal(durationS)
    return {
      adjustedDurationS: roundDecimalToScale(duration, 3),
      durationMin: durationMinutesOffPeak(durationS),
      warning: `${TRAFFIC_LIMITATION} Aucun multiplicateur horaire n'a été appliqué à la durée estimée.`,
    }
  }

  const thousandths = adjustedDurationThousandths(
    durationS,
    period.multiplier,
  )
  const durationMin =
    Number(roundHalfEvenFraction(thousandths, 600n)) / 100
  const increasePercent = trafficIncreasePercent(period.multiplier)

  return {
    adjustedDurationS: Number(thousandths) / 1000,
    durationMin,
    warning:
      `${TRAFFIC_LIMITATION} La durée estimée a été majorée de ` +
      `${increasePercent} % (${formatClockTime(period.start)}-` +
      `${formatClockTime(period.end)}).`,
  }
}

function haversineDistanceM(
  from: Coordinates,
  toLat: number,
  toLon: number,
): number {
  const toRadians = (degrees: number): number => (degrees * Math.PI) / 180
  const originLat = toRadians(from.lat)
  const targetLat = toRadians(toLat)
  const deltaLat = targetLat - originLat
  const deltaLon = toRadians(toLon - from.lon)
  const haversine =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(originLat) * Math.cos(targetLat) * Math.sin(deltaLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(haversine))
}

function findAirportZone(
  origin: Coordinates | null,
  destination: Coordinates | null,
  zones: readonly AirportZone[],
): AirportZone | null {
  for (const zone of zones) {
    for (const point of [origin, destination]) {
      if (point !== null && haversineDistanceM(point, zone.lat, zone.lon) <= zone.radius_m) {
        return zone
      }
    }
  }
  return null
}

function unverifiedWarning(label: string): string {
  return `Supplément non vérifié : ${label}.`
}

interface NightResult {
  readonly surcharge: SurchargeLine | null
  readonly warning: string | null
}

function calculateNightSurcharge(
  value: NightSurchargeValue,
  config: Tariffs['surcharges']['night'],
  localSeconds: number,
  force: boolean | null,
  subtotal: number,
): NightResult {
  const detected =
    value.start !== null &&
    value.end !== null &&
    isTimeInPeriod(
      localSeconds,
      parseClockTime(value.start),
      parseClockTime(value.end),
    )
  const applies = force ?? detected

  if (!applies) {
    return { surcharge: null, warning: null }
  }

  if (
    !config.enabled ||
    value.percentage === null ||
    value.start === null ||
    value.end === null
  ) {
    if (force === true) {
      return {
        surcharge: null,
        warning:
          "Supplément de nuit non configuré : aucun montant n'a été appliqué.",
      }
    }
    return { surcharge: null, warning: null }
  }

  const percentage = parseDecimal(value.percentage)
  const amount = Number(
    roundHalfUpFraction(
      BigInt(subtotal) * percentage.coefficient,
      pow10(percentage.scale) * PERCENT_DIVISOR,
    ),
  )
  const label = `Supplément de nuit (${formatClockTime(value.start)}-${formatClockTime(value.end)})`
  return {
    surcharge: { label, amount_millimes: amount },
    warning: config.verified ? null : unverifiedWarning(label),
  }
}

interface AirportResult {
  readonly surcharge: SurchargeLine | null
  readonly warning: string | null
}

function calculateAirportSurcharge(
  config: Tariffs['surcharges']['airport'],
  origin: Coordinates | null,
  destination: Coordinates | null,
  force: boolean | null,
): AirportResult {
  const zone = findAirportZone(origin, destination, config.value.zones)
  const applies = force ?? (zone !== null)

  if (!applies) {
    return { surcharge: null, warning: null }
  }

  if (!config.enabled || config.value.amount_millimes === null) {
    if (force === true) {
      return {
        surcharge: null,
        warning:
          "Supplément aéroport non configuré : aucun montant n'a été appliqué.",
      }
    }
    return { surcharge: null, warning: null }
  }

  const baseLabel = 'Supplément aéroport'
  const label =
    zone === null ? baseLabel : `${baseLabel} (${zone.name})`
  return {
    surcharge: {
      label,
      amount_millimes: config.value.amount_millimes,
    },
    warning: config.verified ? null : unverifiedWarning(label),
  }
}

interface LuggageResult {
  readonly surcharge: SurchargeLine | null
  readonly warning: string | null
}

function calculateLuggageSurcharge(
  config: Tariffs['surcharges']['luggage'],
  luggageCount: number,
): LuggageResult {
  if (luggageCount <= 0) {
    return { surcharge: null, warning: null }
  }

  if (!config.enabled || config.value.amount_per_bag_millimes === null) {
    return {
      surcharge: null,
      warning:
        "Supplément bagages non configuré : aucun montant n'a été appliqué.",
    }
  }

  const noun = luggageCount === 1 ? 'bagage' : 'bagages'
  const label = `Supplément bagages (${luggageCount} ${noun})`
  return {
    surcharge: {
      label,
      amount_millimes:
        luggageCount * config.value.amount_per_bag_millimes,
    },
    warning: config.verified ? null : unverifiedWarning(label),
  }
}

function rangeAmount(total: number, factor: number): number {
  const parsedFactor = parseDecimal(factor)
  return Number(
    roundHalfUpFraction(
      BigInt(total) * parsedFactor.coefficient,
      pow10(parsedFactor.scale),
    ),
  )
}

export function estimateFare(
  distanceM: number,
  durationS: number,
  tariffs: Tariffs,
  options: FareOptions = {},
): FareEstimateResult {
  if (!Number.isFinite(distanceM) || distanceM <= 0) {
    throw new ValidationError(
      'La distance doit être un nombre positif fini.',
    )
  }
  if (!Number.isFinite(durationS) || durationS < 0) {
    throw new ValidationError(
      'La durée doit être un nombre positif ou nul fini.',
    )
  }

  const luggageCount = options.luggageCount ?? 0
  if (!Number.isInteger(luggageCount) || luggageCount < 0) {
    throw new ValidationError(
      'Le nombre de bagages doit être un entier positif ou nul.',
    )
  }

  const now = options.now ?? new Date()
  const traffic = applyTraffic(
    durationS,
    options.departureTime,
    tariffs,
    now,
  )
  const localSeconds = tunisLocalSeconds(options.departureTime, now)

  const distancePart = distancePartMillimes(
    distanceM,
    tariffs.step_meters,
    tariffs.step_millimes,
  )
  const waitingPart = 0
  const warnings: string[] = []

  if (
    tariffs.waiting_millimes_per_step === null ||
    tariffs.waiting_step_seconds === null
  ) {
    warnings.push(
      "Tarif d'attente non configuré : les frais d'attente ne sont pas inclus.",
    )
  }

  const subtotal =
    tariffs.base_fare_millimes + distancePart + waitingPart
  const surcharges: SurchargeLine[] = []

  const night = calculateNightSurcharge(
    tariffs.surcharges.night.value,
    tariffs.surcharges.night,
    localSeconds,
    options.forceNightSurcharge ?? null,
    subtotal,
  )
  if (night.surcharge !== null) {
    surcharges.push(night.surcharge)
  }
  if (night.warning !== null) {
    warnings.push(night.warning)
  }

  const airport = calculateAirportSurcharge(
    tariffs.surcharges.airport,
    options.origin ?? null,
    options.destination ?? null,
    options.forceAirportSurcharge ?? null,
  )
  if (airport.surcharge !== null) {
    surcharges.push(airport.surcharge)
  }
  if (airport.warning !== null) {
    warnings.push(airport.warning)
  }

  const luggage = calculateLuggageSurcharge(
    tariffs.surcharges.luggage,
    luggageCount,
  )
  if (luggage.surcharge !== null) {
    surcharges.push(luggage.surcharge)
  }
  if (luggage.warning !== null) {
    warnings.push(luggage.warning)
  }

  warnings.push(traffic.warning)

  const surchargeTotal = surcharges.reduce(
    (total, surcharge) => total + surcharge.amount_millimes,
    0,
  )
  const total = subtotal + surchargeTotal
  const breakdown: FareBreakdown = {
    base_fare: tariffs.base_fare_millimes,
    distance_part: distancePart,
    waiting_part: waitingPart,
    surcharges,
    total,
  }

  return {
    price_min: rangeAmount(total, tariffs.range_factor_min),
    price_max: rangeAmount(total, tariffs.range_factor_max),
    breakdown,
    distance_km: roundTripDistanceKm(distanceM),
    duration_min: traffic.durationMin,
    warnings,
    adjusted_duration_s: traffic.adjustedDurationS,
  }
}

export function roundTripDistanceKm(distanceM: number): number {
  return roundDecimalToScale(parseDecimal(distanceM / 1000), 3)
}
