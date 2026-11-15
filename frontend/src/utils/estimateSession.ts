import type {
  EstimateResponse,
  EstimateSession,
  RequestedSupplements,
  SelectedPlace,
} from '../types/api'

const STORAGE_KEY = 'taxiprix:last-estimate'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isSelectedPlace(value: unknown): value is SelectedPlace {
  return (
    isRecord(value) &&
    typeof value.label === 'string' &&
    typeof value.lat === 'number' &&
    Number.isFinite(value.lat) &&
    typeof value.lon === 'number' &&
    Number.isFinite(value.lon)
  )
}

function isRequestedSupplements(
  value: unknown,
): value is RequestedSupplements {
  return (
    isRecord(value) &&
    typeof value.night === 'boolean' &&
    typeof value.airport === 'boolean' &&
    typeof value.luggage_count === 'number' &&
    Number.isInteger(value.luggage_count) &&
    value.luggage_count >= 0
  )
}

function isEstimateResponse(value: unknown): value is EstimateResponse {
  if (!isRecord(value)) {
    return false
  }

  const geometry = value.route_geometry
  const breakdown = value.breakdown

  return (
    typeof value.estimate_id === 'string' &&
    value.estimate_id.length > 0 &&
    typeof value.price_min === 'number' &&
    typeof value.price_max === 'number' &&
    typeof value.distance_km === 'number' &&
    typeof value.duration_min === 'number' &&
    Array.isArray(value.warnings) &&
    isRecord(breakdown) &&
    typeof breakdown.base_fare === 'number' &&
    typeof breakdown.distance_part === 'number' &&
    typeof breakdown.waiting_part === 'number' &&
    typeof breakdown.total === 'number' &&
    Array.isArray(breakdown.surcharges) &&
    isRecord(geometry) &&
    Array.isArray(geometry.coordinates)
  )
}

export function saveEstimateSession(session: EstimateSession): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session))
  } catch {
    // A full or unavailable storage must not block the estimate result.
  }
}

export function loadEstimateSession(): EstimateSession | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return null
    }

    const value: unknown = JSON.parse(raw)
    if (
      isRecord(value) &&
      isEstimateResponse(value.response) &&
      isSelectedPlace(value.origin) &&
      isSelectedPlace(value.destination) &&
      typeof value.requested_at === 'string' &&
      (value.saved_price_millimes === undefined ||
        value.saved_price_millimes === null ||
        (typeof value.saved_price_millimes === 'number' &&
          Number.isFinite(value.saved_price_millimes))) &&
      (value.requested_supplements === undefined ||
        isRequestedSupplements(value.requested_supplements))
    ) {
      return value as unknown as EstimateSession
    }
  } catch {
    return null
  }

  return null
}

export function persistSavedPrice(
  estimateId: string,
  actualPriceMillimes: number,
): void {
  const session = loadEstimateSession()
  if (session === null || session.response.estimate_id !== estimateId) {
    return
  }
  saveEstimateSession({
    ...session,
    saved_price_millimes: actualPriceMillimes,
  })
}

export function clearEstimateSession(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}
