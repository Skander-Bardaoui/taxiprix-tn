import { useEffect, useState } from 'react'

import { getErrorMessage, getTariffs } from '../services/api'
import type { Tariffs } from '../types/api'

interface TariffsState {
  tariffs: Tariffs | null
  isLoading: boolean
  error: string | null
  reload: () => void
}

export function useTariffs(): TariffsState {
  const [tariffs, setTariffs] = useState<Tariffs | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let isActive = true

    getTariffs(controller.signal)
      .then((nextTariffs) => {
        if (isActive) {
          setTariffs(nextTariffs)
        }
      })
      .catch((requestError: unknown) => {
        if (
          !isActive ||
          (requestError instanceof DOMException &&
            requestError.name === 'AbortError')
        ) {
          return
        }
        setError(getErrorMessage(requestError))
      })
      .finally(() => {
        if (isActive) {
          setIsLoading(false)
        }
      })

    return () => {
      isActive = false
      controller.abort()
    }
  }, [reloadKey])

  return {
    tariffs,
    isLoading,
    error,
    reload: () => {
      setIsLoading(true)
      setError(null)
      setReloadKey((currentKey) => currentKey + 1)
    },
  }
}
