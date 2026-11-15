import {
  departureTimeToUtcIso,
  formatClockTime,
  isTimeInPeriod,
  normalizeSecondsOfDay,
  parseClockTime,
  parseIsoDateTime,
  tunisLocalSeconds,
} from '../_shared/datetime.ts'
import { ValidationError } from '../_shared/errors.ts'
import { assertEquals, assertThrows } from './asserts.ts'

Deno.test('parses and formats clock times', () => {
  assertEquals(parseClockTime('07:00'), 7 * 3600)
  assertEquals(parseClockTime('16:30:00'), 16 * 3600 + 30 * 60)
  assertEquals(parseClockTime(' 05:00 '), 5 * 3600)
  assertEquals(formatClockTime('07:00:00'), '07:00')
  assertEquals(formatClockTime('16:30'), '16:30')

  assertThrows(() => parseClockTime('24:00'), ValidationError)
  assertThrows(() => parseClockTime('7:00'), ValidationError)
  assertThrows(() => parseClockTime('07:60'), ValidationError)
})

Deno.test('evaluates inclusive start and exclusive end periods', () => {
  const start = 7 * 3600
  const end = 9 * 3600
  assertEquals(isTimeInPeriod(start, start, end), true)
  assertEquals(isTimeInPeriod(end - 1, start, end), true)
  assertEquals(isTimeInPeriod(end, start, end), false)
  assertEquals(isTimeInPeriod(start - 1, start, end), false)
})

Deno.test('evaluates periods crossing midnight', () => {
  const start = 22 * 3600
  const end = 5 * 3600
  assertEquals(isTimeInPeriod(23 * 3600, start, end), true)
  assertEquals(isTimeInPeriod(4 * 3600 + 59 * 60, start, end), true)
  assertEquals(isTimeInPeriod(5 * 3600, start, end), false)
  assertEquals(isTimeInPeriod(12 * 3600, start, end), false)
})

Deno.test('reads naive ISO datetimes as Tunis local time', () => {
  const parts = parseIsoDateTime('2026-11-16T12:00:00')
  assertEquals(parts.localSeconds, 12 * 3600)
  assertEquals(parts.utcMillis, Date.UTC(2026, 10, 16, 11, 0, 0))
})

Deno.test('converts explicit offsets to Tunis local time', () => {
  const utc = parseIsoDateTime('2026-11-16T12:00:00Z')
  assertEquals(utc.localSeconds, 13 * 3600)

  const plusTwo = parseIsoDateTime('2026-11-16T12:00:00+02:00')
  assertEquals(plusTwo.localSeconds, 11 * 3600)
})

Deno.test('rejects invalid ISO datetimes', () => {
  assertThrows(
    () => parseIsoDateTime('2026-02-30T12:00:00'),
    ValidationError,
  )
  assertThrows(() => parseIsoDateTime('2026-11-16'), ValidationError)
  assertThrows(() => parseIsoDateTime('nope'), ValidationError)
  assertThrows(
    () => parseIsoDateTime('2026-11-16T12:00:00+15:00'),
    ValidationError,
  )
})

Deno.test('converts departure times to UTC ISO strings', () => {
  assertEquals(departureTimeToUtcIso(null), null)
  assertEquals(departureTimeToUtcIso(undefined), null)
  assertEquals(
    departureTimeToUtcIso('2026-11-16T12:00:00'),
    '2026-11-16T11:00:00.000Z',
  )
})

Deno.test('uses Tunis time when no departure time is given', () => {
  assertEquals(
    tunisLocalSeconds(undefined, new Date('2026-11-16T07:00:00Z')),
    8 * 3600,
  )
  assertEquals(
    tunisLocalSeconds(null, new Date('2026-11-16T22:30:00Z')),
    23 * 3600 + 30 * 60,
  )
  assertEquals(
    tunisLocalSeconds('2026-11-16T23:00:00', new Date('2026-01-01T00:00:00Z')),
    23 * 3600,
  )
})

Deno.test('normalizes seconds of day', () => {
  assertEquals(normalizeSecondsOfDay(-1), 86399)
  assertEquals(normalizeSecondsOfDay(3600), 3600)
  assertEquals(normalizeSecondsOfDay(90000), 3600)
})
