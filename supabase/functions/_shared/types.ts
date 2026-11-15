export interface Coordinates {
  readonly lat: number
  readonly lon: number
}

export interface UserIdentity {
  readonly id: string
}

export interface GeocodeResult {
  readonly label: string
  readonly lat: number
  readonly lon: number
}

export interface TrafficMultiplier {
  readonly start: string
  readonly end: string
  readonly multiplier: number
}

export interface NightSurchargeValue {
  readonly percentage: number | null
  readonly start: string | null
  readonly end: string | null
}

export interface AirportZone {
  readonly name: string
  readonly lat: number
  readonly lon: number
  readonly radius_m: number
}

export interface AirportSurchargeValue {
  readonly amount_millimes: number | null
  readonly zones: readonly AirportZone[]
}

export interface LuggageSurchargeValue {
  readonly amount_per_bag_millimes: number | null
}

export interface SurchargeConfig<T> {
  readonly enabled: boolean
  readonly verified: boolean
  readonly value: T
}

export interface Surcharges {
  readonly night: SurchargeConfig<NightSurchargeValue>
  readonly airport: SurchargeConfig<AirportSurchargeValue>
  readonly luggage: SurchargeConfig<LuggageSurchargeValue>
}

export interface Tariffs {
  readonly currency: string
  readonly last_update: string
  readonly base_fare_millimes: number
  readonly step_millimes: number
  readonly step_meters: number
  readonly waiting_millimes_per_step: number | null
  readonly waiting_step_seconds: number | null
  readonly range_factor_min: number
  readonly range_factor_max: number
  readonly traffic_multipliers: readonly TrafficMultiplier[]
  readonly surcharges: Surcharges
}

export interface SurchargeLine {
  readonly label: string
  readonly amount_millimes: number
}

export interface FareBreakdown {
  readonly base_fare: number
  readonly distance_part: number
  readonly waiting_part: number
  readonly surcharges: readonly SurchargeLine[]
  readonly total: number
}

export interface FareEstimate {
  readonly price_min: number
  readonly price_max: number
  readonly breakdown: FareBreakdown
  readonly distance_km: number
  readonly duration_min: number
  readonly warnings: readonly string[]
}

export interface FareEstimateResult extends FareEstimate {
  readonly adjusted_duration_s: number
}

export interface FareOptions {
  readonly departureTime?: string | null
  readonly origin?: Coordinates | null
  readonly destination?: Coordinates | null
  readonly forceNightSurcharge?: boolean | null
  readonly forceAirportSurcharge?: boolean | null
  readonly luggageCount?: number
  readonly now?: Date
}

export interface RouteGeometry {
  readonly type: 'LineString'
  readonly coordinates: readonly (readonly [number, number])[]
}

export interface EstimateRequestBody {
  readonly origin: Coordinates
  readonly destination: Coordinates
  readonly departure_time?: string | null
  readonly force_night?: boolean | null
  readonly force_airport?: boolean | null
  readonly luggage_count?: number
  readonly origin_label?: string | null
  readonly dest_label?: string | null
}

export interface EstimateResponseBody extends FareEstimate {
  readonly estimate_id: string
  readonly route_geometry: RouteGeometry
}

export interface TariffRow {
  readonly id: string
  readonly active: boolean
  readonly currency: string
  readonly last_update: string
  readonly base_fare_millimes: number
  readonly step_millimes: number
  readonly step_meters: number
  readonly waiting_millimes_per_step: number | null
  readonly waiting_step_seconds: number | null
  readonly range_factor_min: number
  readonly range_factor_max: number
  readonly traffic_multipliers: unknown
  readonly surcharges: unknown
  readonly created_at: string
}

export interface EstimateInsert {
  readonly user_id: string
  readonly origin_label: string | null
  readonly dest_label: string | null
  readonly origin_lat: number
  readonly origin_lon: number
  readonly dest_lat: number
  readonly dest_lon: number
  readonly distance_m: number
  readonly duration_s: number
  readonly departure_time: string | null
  readonly price_min: number
  readonly price_max: number
  readonly breakdown: FareBreakdown
  readonly surcharges_json: readonly SurchargeLine[]
  readonly warnings: readonly string[]
  readonly route_geometry: RouteGeometry
}

export interface OrsFeature {
  readonly properties: {
    readonly summary: {
      readonly distance: number
      readonly duration: number
    }
  }
  readonly geometry: {
    readonly type: string
    readonly coordinates: readonly (readonly [number, number])[]
  }
}

export interface OrsDirectionsPayload {
  readonly features: readonly OrsFeature[]
}

export interface OrsGeocodeFeature {
  readonly properties: {
    readonly label?: string
    readonly name?: string
  }
  readonly geometry: {
    readonly coordinates: readonly [number, number]
  }
}

export interface OrsGeocodePayload {
  readonly features: readonly OrsGeocodeFeature[]
}
