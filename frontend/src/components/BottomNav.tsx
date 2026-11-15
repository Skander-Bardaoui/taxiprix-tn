import { CarTaxiFront, Gauge, History } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

const items = [
  {
    to: '/',
    label: 'Estimer',
    icon: CarTaxiFront,
    matches: (pathname: string) => pathname === '/' || pathname === '/resultat',
  },
  {
    to: '/historique',
    label: 'Historique',
    icon: History,
    matches: (pathname: string) => pathname === '/historique',
  },
  {
    to: '/tarifs',
    label: 'Tarifs',
    icon: Gauge,
    matches: (pathname: string) => pathname === '/tarifs',
  },
] as const

export function BottomNav() {
  const { pathname } = useLocation()

  return (
    <nav
      aria-label="Navigation mobile"
      className="fixed inset-x-0 bottom-0 z-[1000] border-t border-hairline bg-white/95 pb-safe shadow-[0_-4px_16px_rgba(26,34,56,0.05)] backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-3">
        {items.map((item) => {
          const isCurrent = item.matches(pathname)
          const Icon = item.icon

          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={isCurrent ? 'page' : undefined}
              className={`flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2 ${
                isCurrent ? 'text-navy' : 'text-muted hover:text-navy'
              }`}
            >
              <Icon
                aria-hidden="true"
                size={23}
                className={isCurrent ? 'text-taxi' : undefined}
                strokeWidth={isCurrent ? 2.4 : 1.9}
              />
              <span>{item.label}</span>
              <span
                aria-hidden="true"
                className={`h-1 rounded-full bg-taxi transition-all ${
                  isCurrent ? 'w-6' : 'w-0'
                }`}
              />
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
