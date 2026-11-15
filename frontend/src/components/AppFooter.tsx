import { CarTaxiFront, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

const CURRENT_YEAR = new Date().getFullYear()

export function AppFooter() {
  return (
    <footer className="hidden border-t border-hairline bg-white lg:block">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-8 py-12 lg:grid-cols-[1.4fr_0.8fr_0.8fr]">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-taxi text-navy">
              <CarTaxiFront aria-hidden="true" size={23} strokeWidth={2.2} />
            </span>
            <div>
              <p className="font-display text-lg font-bold tracking-tight text-navy">
                TaxiPrix TN
              </p>
              <p className="text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
                Barème officiel
              </p>
            </div>
          </div>
          <p className="mt-4 max-w-md text-sm leading-6 text-muted">
            Estimation indicative du prix d&apos;une course en taxi individuel à
            partir du barème tarifaire configuré. Le montant affiché au taximètre
            reste le seul montant exigible.
          </p>
          <p className="mt-4 flex items-center gap-2 text-xs font-medium text-emerald-800">
            <ShieldCheck aria-hidden="true" size={15} />
            Montants exprimés en dinars tunisiens (TND)
          </p>
        </div>

        <div>
          <h2 className="text-sm font-bold text-ink">Navigation</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted">
            <li>
              <Link
                to="/"
                className="inline-flex min-h-11 items-center rounded transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
              >
                Estimer un trajet
              </Link>
            </li>
            <li>
              <Link
                to="/tarifs"
                className="inline-flex min-h-11 items-center rounded transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
              >
                Tarifs &amp; réglementation
              </Link>
            </li>
            <li>
              <Link
                to="/historique"
                className="inline-flex min-h-11 items-center rounded transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
              >
                Historique des courses
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h2 className="text-sm font-bold text-ink">Données</h2>
          <p className="mt-4 text-sm leading-6 text-muted">
            Recherche d&apos;adresses via{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-navy underline decoration-hairline underline-offset-2 hover:decoration-taxi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
            >
              OpenStreetMap
            </a>{' '}
            et itinéraires via OpenRouteService. Les temps de trajet ne
            reflètent pas le trafic en temps réel.
          </p>
        </div>
      </div>

      <div className="border-t border-hairline">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between px-8 py-5 text-xs text-muted">
          <p>© {CURRENT_YEAR} TaxiPrix TN. Estimation indicative.</p>
          <p>Interface en français · Devise TND</p>
        </div>
      </div>
    </footer>
  )
}
