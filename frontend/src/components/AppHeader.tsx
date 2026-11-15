import { ArrowLeft, Gauge, History, MapPin } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { Logo } from './Logo'

const pageTitles: Record<string, string> = {
  '/': 'Estimer',
  '/resultat': 'Détail course',
  '/historique': 'Historique',
  '/tarifs': 'Tarifs',
}

const navigation = [
  { to: '/', label: 'Estimer un trajet' },
  { to: '/tarifs', label: 'Tarifs & Réglementation' },
  { to: '/historique', label: 'Historique des courses' },
] as const

function isCurrentPath(pathname: string, target: string): boolean {
  if (target === '/') {
    return pathname === '/' || pathname === '/resultat'
  }
  return pathname === target
}

export function AppHeader() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const isResultPage = pathname === '/resultat'
  const pageTitle = pageTitles[pathname] ?? 'Estimer'

  return (
    <header className="fixed inset-x-0 top-0 z-[1000] border-b border-hairline/80 bg-white/92 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:sticky lg:border-hairline">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 lg:h-[72px] lg:px-8">
        <div className="flex min-w-0 items-center gap-1 lg:gap-10">
          {isResultPage ? (
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="Revenir à la page précédente"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:hidden"
            >
              <ArrowLeft aria-hidden="true" size={22} />
            </button>
          ) : null}

          <Logo subtitle={pageTitle} />

          <nav
            aria-label="Navigation principale"
            className="hidden items-center gap-1 lg:flex"
          >
            {navigation.map((item) => {
              const isCurrent = isCurrentPath(pathname, item.to)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={`flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 ${
                    isCurrent
                      ? 'bg-soft text-navy'
                      : 'text-[#4b5563] hover:bg-canvas hover:text-navy'
                  }`}
                >
                  {item.label}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/tarifs"
            className="hidden min-h-11 items-center gap-2 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:flex"
          >
            <span className="h-2 w-2 rounded-full bg-origin" aria-hidden="true" />
            Tunisie · TND
          </Link>

          <span className="hidden min-h-10 items-center gap-1.5 rounded-full border border-hairline px-3 text-xs font-semibold text-muted lg:flex">
            <MapPin aria-hidden="true" size={14} />
            FR
          </span>

          {!isResultPage && !isCurrentPath(pathname, '/historique') ? (
            <Link
              to="/historique"
              aria-label="Voir l'historique des courses"
              className="grid h-11 w-11 place-items-center rounded-full text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:hidden"
            >
              <History aria-hidden="true" size={21} />
            </Link>
          ) : null}

          {!isResultPage && isCurrentPath(pathname, '/historique') ? (
            <Link
              to="/tarifs"
              aria-label="Voir les tarifs officiels"
              className="grid h-11 w-11 place-items-center rounded-full text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 lg:hidden"
            >
              <Gauge aria-hidden="true" size={21} />
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  )
}
