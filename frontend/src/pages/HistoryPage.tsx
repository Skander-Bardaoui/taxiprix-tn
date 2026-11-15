import {
  ArrowRight,
  Bookmark,
  Clock3,
  Coins,
  History,
  MapPin,
  Route,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { Link } from 'react-router-dom'

const disabledFilters = [
  'Tous (0)',
  'Avec aéroport',
  'Tarif nuit',
  'Grand Tunis',
] as const

export function HistoryPage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold tracking-[0.1em] text-navy uppercase">
            <History aria-hidden="true" size={13} />
            Historique
          </p>
          <h1 className="mt-3 font-display text-[28px] leading-tight font-bold tracking-tight text-ink lg:text-[34px]">
            Vos trajets estimés
          </h1>
          <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
            Retrouvez ici vos prochaines estimations enregistrées et leurs
            détails.
          </p>
        </div>
        <span className="rounded-full border border-hairline bg-white px-3 py-2 text-xs font-semibold text-muted">
          0 trajet
        </span>
      </div>

      <div className="mt-6 rounded-2xl border border-hairline bg-white p-3 shadow-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              aria-hidden="true"
              size={17}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            />
            <label htmlFor="history-search" className="sr-only">
              Rechercher dans l&apos;historique
            </label>
            <input
              id="history-search"
              type="search"
              disabled
              placeholder="Rechercher une adresse…"
              className="h-11 w-full rounded-xl border border-hairline bg-canvas pr-3 pl-9 text-sm text-muted disabled:cursor-not-allowed"
            />
          </div>
          <div
            role="group"
            aria-label="Filtres de l’historique"
            tabIndex={0}
            className="no-scrollbar flex items-center gap-2 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-soft text-muted">
              <SlidersHorizontal aria-hidden="true" size={16} />
            </span>
            {disabledFilters.map((filter, index) => (
              <button
                key={filter}
                type="button"
                disabled
                className={`flex min-h-11 shrink-0 items-center rounded-full px-3 text-xs font-semibold disabled:cursor-not-allowed ${
                  index === 0
                    ? 'bg-navy text-white'
                    : 'bg-canvas text-muted'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: Clock3,
            label: 'Trajets enregistrés',
            value: '0',
          },
          {
            icon: Coins,
            label: 'Dépense moyenne',
            value: '—',
          },
          {
            icon: Route,
            label: 'Distance cumulée',
            value: '0 km',
          },
        ].map((stat) => {
          const Icon = stat.icon
          return (
            <div
              key={stat.label}
              className="rounded-2xl border border-hairline bg-white p-4 shadow-card"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-bold tracking-[0.08em] text-muted uppercase">
                  {stat.label}
                </p>
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-soft text-navy">
                  <Icon aria-hidden="true" size={16} />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-bold text-ink">
                {stat.value}
              </p>
            </div>
          )
        })}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(300px,0.7fr)]">
        <section
          aria-labelledby="history-list-title"
          className="rounded-2xl border border-hairline bg-white p-5 shadow-card lg:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <h2
              id="history-list-title"
              className="font-display text-lg font-bold tracking-tight text-ink"
            >
              Dernières estimations
            </h2>
            <span className="rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold text-navy">
              0 élément
            </span>
          </div>

          <div className="mt-8 flex flex-col items-center px-2 py-10 text-center sm:py-14">
            <div className="relative grid h-20 w-20 place-items-center rounded-full bg-soft text-navy">
              <MapPin aria-hidden="true" size={30} />
              <span className="absolute -right-1 -bottom-1 grid h-8 w-8 place-items-center rounded-full bg-taxi text-navy shadow-card">
                <Bookmark aria-hidden="true" size={15} />
              </span>
            </div>
            <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">
              Aucun trajet enregistré
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
              Vos estimations apparaîtront ici dès que la fonction
              d&apos;enregistrement des trajets sera disponible.
            </p>
            <Link
              to="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
            >
              Estimer mon premier trajet
              <ArrowRight aria-hidden="true" size={16} className="text-taxi" />
            </Link>
          </div>
        </section>

        <aside className="rounded-2xl border border-dashed border-[#d4c5ab] bg-[#fffdf7] p-5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff0bf] text-[#7a5a00]">
            <Bookmark aria-hidden="true" size={19} />
          </span>
          <h2 className="mt-3 font-display text-base font-bold text-ink">
            Bientôt disponible
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            L&apos;enregistrement des courses sera ajouté à une prochaine étape,
            avec le détail du prix, de la distance et de la durée.
          </p>
          <p className="mt-4 rounded-xl bg-white px-3 py-2.5 text-xs leading-5 text-muted">
            En attendant, chaque estimation reste disponible pendant votre
            session de navigation.
          </p>
        </aside>
      </div>
    </div>
  )
}
