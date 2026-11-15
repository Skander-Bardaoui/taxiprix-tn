import {
  createGeocodeCache,
  normalizeCacheKey,
  normalizeReverseCacheKey,
} from '../_shared/geocode_cache.ts'
import { assertEquals } from './asserts.ts'

const TUNIS = [{ label: 'Tunis', lat: 36.8065, lon: 10.1815 }]

Deno.test('normalizes cache keys', () => {
  assertEquals(normalizeCacheKey('  Tunis  '), 'tunis')
  assertEquals(normalizeCacheKey('LA MARSA'), 'la marsa')
  assertEquals(
    normalizeReverseCacheKey({ lat: 36.8065123, lon: 10.1814987 }),
    'reverse:36.80651:10.18150',
  )
})

Deno.test('caches results until the TTL expires', () => {
  let current = 0
  const cache = createGeocodeCache(10, 8, () => current)
  cache.set('tunis', TUNIS)
  assertEquals(cache.get('tunis'), TUNIS)

  current = 9999
  assertEquals(cache.get('tunis'), TUNIS)

  current = 10000
  assertEquals(cache.get('tunis'), null)
})

Deno.test('evicts the oldest entry when full', () => {
  let current = 0
  const cache = createGeocodeCache(60, 2, () => current)
  cache.set('a', TUNIS)
  cache.set('b', TUNIS)
  cache.set('c', TUNIS)

  assertEquals(cache.get('a'), null)
  assertEquals(cache.get('b'), TUNIS)
  assertEquals(cache.get('c'), TUNIS)
})
