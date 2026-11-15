export interface Coordinates {
  lat: number
  lon: number
}

export interface GeocodeResult {
  label: string
  lat: number
  lon: number
}

export interface SelectedPlace extends GeocodeResult {}

export interface TrafficMultiplier {
  start: string
  end: string
  multiplier: number
}

export interface NightSurchargeValue {
  percentage: number | null
  start: string | null
  end: string | null
}

export interface AirportZone {
  name: string
  lat: number
  lon: number
  radius_m: number
}

export interface AirportSurchargeValue {
  amount_millimes: number | null
  zones: AirportZone[]
}

export interface LuggageSurchargeValue {
  amount_per_bag_millimes: number | null
}

export interface SurchargeConfig<T> {
  enabled: boolean
  verified: boolean
  value: T
}

export interface Surcharges {
  night: SurchargeConfig<NightSurchargeValue>
  airport: SurchargeConfig<AirportSurchargeValue>
  luggage: SurchargeConfig<LuggageSurchargeValue>
}

export interface Tariffs {
  currency: string
  last_update: string
  base_fare_millimes: number
  step_millimes: number
  step_meters: number
  waiting_millimes_per_step: number | null
  waiting_step_seconds: number | null
  range_factor_min: number
  range_factor_max: number
  traffic_multipliers: TrafficMultiplier[]
  surcharges: Surcharges
}

export interface Surcharge {
  label: string
  amount_millimes: number
}

export interface FareBreakdown {
  base_fare: number
  distance_part: number
  waiting_part: number
  surcharges: Surcharge[]
  total: number
}

export interface FareEstimate {
  price_min: number
  price_max: number
  breakdown: FareBreakdown
  distance_km: number
  duration_min: number
  warnings: string[]
}

export interface RouteGeometry {
  type: 'LineString'
  coordinates: [number, number][]
}

export interface EstimateResponse extends FareEstimate {
  route_geometry: RouteGeometry
}

export interface EstimateRequest {
  origin: Coordinates
  destination: Coordinates
  departure_time?: string
  force_night_surcharge?: boolean
  force_airport_surcharge?: boolean
  luggage_count?: number
}

export interface EstimateSession {
  response: EstimateResponse
  origin: SelectedPlace
  destination: SelectedPlace
  requested_at: string
}
