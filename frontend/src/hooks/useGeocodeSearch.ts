import { useEffect, useState } from 'react'

import { getErrorMessage, searchLocations } from '../services/api'
import type { GeocodeResult } from '../types/api'
import { useDebounce } from './useDebounce'

const SEARCH_DEBOUNCE_MS = 400
const MIN_QUERY_LENGTH = 2

interface SettledSearch {
  query: string
  results: GeocodeResult[]
  error: string | null
}

interface GeocodeSearchState {
  results: GeocodeResult[]
  isSearching: boolean
  hasSearched: boolean
  error: string | null
}

const EMPTY_SEARCH: SettledSearch = {
  query: '',
  results: [],
  error: null,
}

export function useGeocodeSearch(
  query: string,
  enabled = true,
): GeocodeSearchState {
  const debouncedQuery = useDebounce(query.trim(), SEARCH_DEBOUNCE_MS)
  const [settledSearch, setSettledSearch] =
    useState<SettledSearch>(EMPTY_SEARCH)

  useEffect(() => {
    if (!enabled || debouncedQuery.length < MIN_QUERY_LENGTH) {
      return
    }

    const controller = new AbortController()
    let isActive = true

    searchLocations(debouncedQuery, controller.signal)
      .then((nextResults) => {
        if (isActive) {
          setSettledSearch({
            query: debouncedQuery,
            results: nextResults,
            error: null,
          })
        }
      })
      .catch((searchError: unknown) => {
        if (
          !isActive ||
          (searchError instanceof DOMException &&
            searchError.name === 'AbortError')
        ) {
          return
        }
        setSettledSearch({
          query: debouncedQuery,
          results: [],
          error: getErrorMessage(searchError),
        })
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [debouncedQuery, enabled])

  const isActiveQuery = enabled && debouncedQuery.length >= MIN_QUERY_LENGTH
  const isSettled = isActiveQuery && settledSearch.query === debouncedQuery

  return {
    results: isSettled ? settledSearch.results : [],
    isSearching: isActiveQuery && !isSettled,
    hasSearched: isSettled,
    error: isSettled ? settledSearch.error : null,
  }
}
