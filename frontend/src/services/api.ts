import type {
  EstimateRequest,
  EstimateResponse,
  GeocodeResult,
  Tariffs,
} from '../types/api'

const DEFAULT_API_URL = 'http://127.0.0.1:8000'

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() || DEFAULT_API_URL
).replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number | null
  readonly code: string | null

  constructor(message: string, status: number | null, code: string | null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function buildResponseError(response: Response): Promise<ApiError> {
  const fallback = `Le serveur a répondu avec le statut ${response.status}.`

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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...init?.headers,
      },
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new ApiError(
      "Impossible de joindre le serveur TaxiPrix. Vérifiez que l'API est démarrée, puis réessayez.",
      null,
      'network_error',
    )
  }

  if (!response.ok) {
    throw await buildResponseError(response)
  }

  return (await response.json()) as T
}

export function searchLocations(
  query: string,
  signal?: AbortSignal,
): Promise<GeocodeResult[]> {
  const params = new URLSearchParams({ q: query })
  return request<GeocodeResult[]>(`/geocode/search?${params.toString()}`, {
    signal,
  })
}

export function createEstimate(
  payload: EstimateRequest,
): Promise<EstimateResponse> {
  return request<EstimateResponse>('/estimate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export function getTariffs(signal?: AbortSignal): Promise<Tariffs> {
  return request<Tariffs>('/tariffs', { signal })
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message
  }
  if (error instanceof Error && error.name === 'AbortError') {
    return ''
  }
  return 'Une erreur inattendue est survenue. Veuillez réessayer.'
}
