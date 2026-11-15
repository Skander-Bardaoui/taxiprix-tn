import { ValidationError } from './errors.ts'

const ISO_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?$/

const TUNIS_OFFSET_MINUTES = 60
const SECONDS_PER_DAY = 24 * 60 * 60

export interface IsoDateTimeParts {
  readonly utcMillis: number
  readonly localSeconds: number
}

function pad(value: number): string {
  return value.toString().padStart(2, '0')
}

export function parseClockTime(value: string): number {
  const match = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(value.trim())
  if (match === null) {
    throw new ValidationError(`Horaire invalide : ${value}.`)
  }

  const hour = Number(match[1])
  const minute = Number(match[2])
  const second = match[3] === undefined ? 0 : Number(match[3])
  if (hour > 23 || minute > 59 || second > 59) {
    throw new ValidationError(`Horaire invalide : ${value}.`)
  }
  return hour * 3600 + minute * 60 + second
}

export function formatClockTime(value: string): string {
  const totalSeconds = parseClockTime(value)
  const hour = Math.floor(totalSeconds / 3600)
  const minute = Math.floor((totalSeconds % 3600) / 60)
  return `${pad(hour)}:${pad(minute)}`
}

export function isTimeInPeriod(
  currentSeconds: number,
  startSeconds: number,
  endSeconds: number,
): boolean {
  if (startSeconds <= endSeconds) {
    return currentSeconds >= startSeconds && currentSeconds < endSeconds
  }
  return currentSeconds >= startSeconds || currentSeconds < endSeconds
}

function parseOffsetMinutes(offset: string | undefined): number {
  if (offset === undefined) {
    return 0
  }
  if (offset === 'Z') {
    return 0
  }

  const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset)
  if (match === null) {
    throw new ValidationError('La date de départ est invalide.')
  }
  const hours = Number(match[2])
  const minutes = Number(match[3])
  if (hours > 14 || minutes > 59) {
    throw new ValidationError('La date de départ est invalide.')
  }
  const sign = match[1] === '-' ? -1 : 1
  return sign * (hours * 60 + minutes)
}

export function parseIsoDateTime(value: string): IsoDateTimeParts {
  const match = ISO_DATE_TIME_PATTERN.exec(value.trim())
  if (match === null) {
    throw new ValidationError('La date de départ est invalide.')
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] === undefined ? 0 : Number(match[6])
  const fraction = match[7] ?? ''
  const milliseconds = Number(fraction.padEnd(3, '0').slice(0, 3))

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new ValidationError('La date de départ est invalide.')
  }

  const utcMillisWithoutOffset = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
    second,
    milliseconds,
  )
  const check = new Date(utcMillisWithoutOffset)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new ValidationError('La date de départ est invalide.')
  }

  const hasExplicitOffset = match[8] !== undefined
  const offsetMinutes = parseOffsetMinutes(match[8])
  const utcMillis = hasExplicitOffset
    ? utcMillisWithoutOffset - offsetMinutes * 60_000
    : utcMillisWithoutOffset - TUNIS_OFFSET_MINUTES * 60_000

  const localDate = new Date(
    utcMillis + TUNIS_OFFSET_MINUTES * 60_000,
  )
  const localSeconds =
    localDate.getUTCHours() * 3600 +
    localDate.getUTCMinutes() * 60 +
    localDate.getUTCSeconds()

  return { utcMillis, localSeconds }
}

export function tunisLocalSeconds(
  departureTime: string | null | undefined,
  now: Date = new Date(),
): number {
  if (departureTime === null || departureTime === undefined) {
    const shifted = new Date(now.getTime() + TUNIS_OFFSET_MINUTES * 60_000)
    return (
      shifted.getUTCHours() * 3600 +
      shifted.getUTCMinutes() * 60 +
      shifted.getUTCSeconds()
    )
  }
  return parseIsoDateTime(departureTime).localSeconds
}

export function departureTimeToUtcIso(
  departureTime: string | null | undefined,
): string | null {
  if (departureTime === null || departureTime === undefined) {
    return null
  }
  return new Date(parseIsoDateTime(departureTime).utcMillis).toISOString()
}

export function normalizeSecondsOfDay(seconds: number): number {
  const normalized = seconds % SECONDS_PER_DAY
  return normalized < 0 ? normalized + SECONDS_PER_DAY : normalized
}
