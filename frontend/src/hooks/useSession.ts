import { useState, useEffect } from 'react'
import type { Session } from '@supabase/supabase-js'

import { getErrorMessage } from '../services/errors'
import { ensureSession, getSupabaseClient } from '../services/supabase'

export type SessionStatus = 'loading' | 'ready' | 'error'

export interface SessionState {
  status: SessionStatus
  userId: string | null
  error: string | null
  retry: () => void
}

interface InternalSessionState {
  status: SessionStatus
  userId: string | null
  error: string | null
}

const LOADING_STATE: InternalSessionState = {
  status: 'loading',
  userId: null,
  error: null,
}

export function useSession(): SessionState {
  const [state, setState] = useState<InternalSessionState>(LOADING_STATE)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let isActive = true
    let unsubscribe: (() => void) | null = null

    const markReady = (session: Session) => {
      if (isActive) {
        setState({
          status: 'ready',
          userId: session.user.id,
          error: null,
        })
      }
    }

    const markFailed = (error: unknown) => {
      if (isActive) {
        setState({
          status: 'error',
          userId: null,
          error: getErrorMessage(error),
        })
      }
    }

    const recover = () => {
      if (!isActive) {
        return
      }
      setState(LOADING_STATE)
      void ensureSession().then(markReady).catch(markFailed)
    }

    try {
      const client = getSupabaseClient()
      const { data } = client.auth.onAuthStateChange((event, session) => {
        if (!isActive) {
          return
        }

        if (session !== null) {
          markReady(session)
          return
        }

        if (event === 'SIGNED_OUT') {
          window.setTimeout(recover, 0)
        }
      })
      unsubscribe = () => {
        data.subscription.unsubscribe()
      }
    } catch (error) {
      markFailed(error)
    }

    recover()

    return () => {
      isActive = false
      unsubscribe?.()
    }
  }, [attempt])

  return {
    ...state,
    retry: () => {
      setState(LOADING_STATE)
      setAttempt((currentAttempt) => currentAttempt + 1)
    },
  }
}
