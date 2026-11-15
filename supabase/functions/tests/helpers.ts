import rawFixture from '../_shared/fixtures/golden_cases.json' with {
  type: 'json',
}
import type {
  Coordinates,
  FareBreakdown,
  Surcharges,
  Tariffs,
} from '../_shared/types.ts'

export interface GoldenCase {
  readonly name: string
  readonly description: string
  readonly distance_m: number
  readonly duration_s: number
  readonly departure_time: string
  readonly origin: Coordinates | null
  readonly destination: Coordinates | null
  readonly force_night_surcharge: boolean | null
  readonly force_airport_surcharge: boolean | null
  readonly luggage_count: number
  readonly tariffs: Tariffs
  readonly expected: {
    readonly price_min: number
    readonly price_max: number
    readonly breakdown: FareBreakdown
    readonly distance_km: number
    readonly duration_min: number
    readonly warnings: readonly string[]
  }
}

export interface GoldenFixture {
  readonly schema_version: number
  readonly description: string
  readonly source: string
  readonly default_tariffs: Tariffs
  readonly cases: readonly GoldenCase[]
}

export const fixture = rawFixture as unknown as GoldenFixture

export const goldenCaseNames = fixture.cases.map((item) => item.name)

export function findGoldenCase(name: string): GoldenCase {
  const found = fixture.cases.find((item) => item.name === name)
  if (found === undefined) {
    throw new Error(`Golden case not found: ${name}`)
  }
  return found
}

export function tariffsWith(
  overrides: Partial<Omit<Tariffs, 'surcharges'>> & {
    readonly surcharges?: Surcharges
  } = {},
): Tariffs {
  return { ...fixture.default_tariffs, ...overrides }
}

export const TUNIS_CENTRE: Coordinates = { lat: 36.8065, lon: 10.1815 }
export const TUNIS_CARTHAGE: Coordinates = { lat: 36.851, lon: 10.2272 }
