import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { useSession } from '../hooks/useSession'
import { AppFooter } from './AppFooter'
import { AppHeader } from './AppHeader'
import { BottomNav } from './BottomNav'
import { ErrorAlert } from './ErrorAlert'

export function AppShell() {
  const { pathname } = useLocation()
  const { status, error, retry } = useSession()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])

  const isSessionBlocked = status === 'error'

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <a
        href="#main-content"
        className="sr-only rounded-lg bg-navy px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[2000]"
      >
        Aller au contenu principal
      </a>
      <AppHeader />
      <main
        id="main-content"
        className="flex-1 pt-[calc(4rem_+_env(safe-area-inset-top))] pb-[calc(5rem_+_env(safe-area-inset-bottom))] lg:pt-0 lg:pb-0"
      >
        {isSessionBlocked ? (
          <div className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-10">
            <ErrorAlert
              title="Connexion indisponible"
              message={error ?? 'Impossible d’ouvrir une session.'}
              onRetry={retry}
            />
          </div>
        ) : (
          <Outlet />
        )}
      </main>
      <AppFooter />
      <BottomNav />
    </div>
  )
}
