import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'

import { AppFooter } from './AppFooter'
import { AppHeader } from './AppHeader'
import { BottomNav } from './BottomNav'

export function AppShell() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <a
        href="#main-content"
        className="sr-only rounded-lg bg-navy px-4 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[2000]"
      >
        Aller au contenu principal
      </a>
      <AppHeader />
      <main id="main-content" className="flex-1 pt-16 pb-20 lg:pt-0 lg:pb-0">
        <Outlet />
      </main>
      <AppFooter />
      <BottomNav />
    </div>
  )
}
