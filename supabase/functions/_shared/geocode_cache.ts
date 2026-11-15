import type { Coordinates, GeocodeResult } from './types.ts'

interface CacheEntry {
  readonly expiresAt: number
  readonly results: readonly GeocodeResult[]
}

export interface GeocodeCache {
  get(key: string): readonly GeocodeResult[] | null
  set(key: string, results: readonly GeocodeResult[]): void
}

export const DEFAULT_CACHE_TTL_SECONDS = 3600
export const DEFAULT_CACHE_MAX_ENTRIES = 256

export function normalizeCacheKey(query: string): string {
  return query.trim().toLocaleLowerCase('fr-FR')
}

export function normalizeReverseCacheKey(coordinates: Coordinates): string {
  return `reverse:${coordinates.lat.toFixed(5)}:${coordinates.lon.toFixed(5)}`
}

export function createGeocodeCache(
  ttlSeconds: number = DEFAULT_CACHE_TTL_SECONDS,
  maxEntries: number = DEFAULT_CACHE_MAX_ENTRIES,
  now: () => number = Date.now,
): GeocodeCache {
  const entries = new Map<string, CacheEntry>()
  const ttlMs = Math.max(ttlSeconds, 1) * 1000

  function pruneExpired(currentTime: number): void {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= currentTime) {
        entries.delete(key)
      }
    }
  }

  return {
    get(key: string): readonly GeocodeResult[] | null {
      const entry = entries.get(key)
      if (entry === undefined) {
        return null
      }
      if (entry.expiresAt <= now()) {
        entries.delete(key)
        return null
      }
      return entry.results
    },
    set(key: string, results: readonly GeocodeResult[]): void {
      const currentTime = now()
      pruneExpired(currentTime)
      if (!entries.has(key) && entries.size >= maxEntries) {
        const oldestKey = entries.keys().next().value
        if (oldestKey !== undefined) {
          entries.delete(oldestKey)
        }
      }
      entries.set(key, {
        expiresAt: currentTime + ttlMs,
        results,
      })
    },
  }
}
