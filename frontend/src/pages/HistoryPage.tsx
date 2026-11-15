import {
  ArrowRight,
  Bookmark,
  Clock3,
  Coins,
  History,
  MapPin,
  Route,
  Search,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { ErrorAlert } from '../components/ErrorAlert'
import { Skeleton } from '../components/Skeleton'
import { Spinner } from '../components/Spinner'
import { useDebounce } from '../hooks/useDebounce'
import {
  HISTORY_PAGE_SIZE,
  deleteEstimate,
  getErrorMessage,
  getHistory,
  getHistoryStats,
} from '../services/api'
import type {
  EstimateResponse,
  EstimateSession,
  HistoryEstimate,
  HistoryPageResult,
  HistoryStats,
  SelectedPlace,
} from '../types/api'
import { saveEstimateSession } from '../utils/estimateSession'
import {
  formatDateTime,
  formatDistance,
  formatDuration,
  formatMillimes,
  formatPriceRange,
} from '../utils/format'

const SEARCH_DEBOUNCE_MS = 400

function buildSession(item: HistoryEstimate): EstimateSession {
  const origin: SelectedPlace = {
    label: item.origin_label ?? 'Point de départ',
    lat: item.origin_lat,
    lon: item.origin_lon,
  }
  const destination: SelectedPlace = {
    label: item.dest_label ?? 'Destination',
    lat: item.dest_lat,
    lon: item.dest_lon,
  }
  const response: EstimateResponse = {
    estimate_id: item.id,
    price_min: item.price_min,
    price_max: item.price_max,
    breakdown: item.breakdown,
    distance_km: item.distance_m / 1000,
    duration_min: item.duration_s / 60,
    warnings: item.warnings,
    route_geometry: item.route_geometry,
  }

  return {
    response,
    origin,
    destination,
    requested_at: item.created_at,
    saved_price_millimes: item.trip?.actual_price_millimes ?? null,
  }
}

interface HistoryCardProps {
  item: HistoryEstimate
  isDeleting: boolean
  onOpen: (item: HistoryEstimate) => void
  onDelete: (item: HistoryEstimate) => void
}

function HistoryCard({
  item,
  isDeleting,
  onOpen,
  onDelete,
}: HistoryCardProps) {
  const originLabel = item.origin_label ?? 'Point de départ'
  const destinationLabel = item.dest_label ?? 'Destination'

  return (
    <article className="rounded-xl border border-hairline bg-white p-3.5 transition-colors hover:border-taxi">
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
        >
          <span className="text-[11px] font-medium text-muted">
            {formatDateTime(item.created_at)}
          </span>
          <span className="mt-1 flex min-w-0 items-center gap-1.5 text-sm font-bold text-ink">
            <span className="truncate">{originLabel}</span>
            <ArrowRight
              aria-hidden="true"
              size={14}
              className="shrink-0 text-[#8a6500]"
            />
            <span className="truncate">{destinationLabel}</span>
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="flex items-center gap-1">
              <Route aria-hidden="true" size={12} />
              {formatDistance(item.distance_m / 1000)}
            </span>
            <span className="flex items-center gap-1">
              <Clock3 aria-hidden="true" size={12} />
              {formatDuration(item.duration_s / 60)}
            </span>
            {item.trip !== null ? (
              <span className="font-semibold text-emerald-800">
                Prix réel : {formatMillimes(item.trip.actual_price_millimes)}
              </span>
            ) : null}
          </span>
        </button>

        <div className="flex shrink-0 flex-col items-end gap-2">
          <span className="font-display text-sm font-bold whitespace-nowrap text-navy">
            {formatPriceRange(item.price_min, item.price_max)}
          </span>
          <button
            type="button"
            onClick={() => onDelete(item)}
            disabled={isDeleting}
            aria-label={`Supprimer l'estimation de ${originLabel} à ${destinationLabel}`}
            className="grid h-11 w-11 place-items-center rounded-lg text-muted transition-colors hover:bg-red-50 hover:text-red-700 disabled:cursor-wait disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
          >
            {isDeleting ? <Spinner size={16} /> : <Trash2 aria-hidden="true" size={16} />}
          </button>
        </div>
      </div>
    </article>
  )
}

function HistorySkeleton() {
  return (
    <div role="status" aria-label="Chargement de l'historique">
      <div className="space-y-2">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="rounded-xl border border-hairline bg-white p-4"
          >
            <Skeleton className="h-3 w-32" />
            <Skeleton className="mt-2 h-4 w-3/4" />
            <Skeleton className="mt-2 h-3 w-1/2" />
          </div>
        ))}
      </div>
      <span className="sr-only">Chargement de vos estimations…</span>
    </div>
  )
}

function HistoryEmptyState({ hasSearch }: { hasSearch: boolean }) {
  return (
    <div className="mt-8 flex flex-col items-center px-2 py-10 text-center sm:py-14">
      <div className="relative grid h-20 w-20 place-items-center rounded-full bg-soft text-navy">
        <MapPin aria-hidden="true" size={30} />
        <span className="absolute -right-1 -bottom-1 grid h-8 w-8 place-items-center rounded-full bg-taxi text-navy shadow-card">
          <Bookmark aria-hidden="true" size={15} />
        </span>
      </div>
      <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">
        {hasSearch ? 'Aucun résultat' : 'Aucune estimation enregistrée'}
      </h3>
      <p className="mt-2 max-w-sm text-sm leading-6 text-muted">
        {hasSearch
          ? 'Aucune estimation ne correspond à cette recherche. Essayez une autre adresse.'
          : 'Vos estimations apparaîtront ici dès votre première recherche de prix.'}
      </p>
      {!hasSearch ? (
        <Link
          to="/"
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
        >
          Estimer mon premier trajet
          <ArrowRight aria-hidden="true" size={16} className="text-taxi" />
        </Link>
      ) : null}
    </div>
  )
}

interface HistoryRequestState {
  key: string
  data: HistoryPageResult | null
  error: string | null
}

export function HistoryPage() {
  const navigate = useNavigate()
  const [searchInput, setSearchInput] = useState('')
  const debouncedSearch = useDebounce(searchInput.trim(), SEARCH_DEBOUNCE_MS)
  const [page, setPage] = useState(1)
  const [requestState, setRequestState] = useState<HistoryRequestState>({
    key: '',
    data: null,
    error: null,
  })
  const [actionError, setActionError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [stats, setStats] = useState<HistoryStats | null>(null)
  const [statsReloadKey, setStatsReloadKey] = useState(0)

  const requestKey = `${page}|${debouncedSearch}|${reloadKey}`
  const isRequestSettled = requestState.key === requestKey
  const isLoading = !isRequestSettled
  const error = isRequestSettled ? requestState.error : null
  const historyData = requestState.data

  useEffect(() => {
    let isActive = true
    const activeKey = `${page}|${debouncedSearch}|${reloadKey}`

    getHistory(page, debouncedSearch)
      .then((nextHistory) => {
        if (isActive) {
          setRequestState({
            key: activeKey,
            data: nextHistory,
            error: null,
          })
        }
      })
      .catch((historyError: unknown) => {
        if (isActive) {
          setRequestState((currentState) => ({
            key: activeKey,
            data: currentState.data,
            error: getErrorMessage(historyError),
          }))
        }
      })

    return () => {
      isActive = false
    }
  }, [page, debouncedSearch, reloadKey])

  useEffect(() => {
    let isActive = true

    getHistoryStats()
      .then((nextStats) => {
        if (isActive) {
          setStats(nextStats)
        }
      })
      .catch(() => {
        if (isActive) {
          setStats(null)
        }
      })

    return () => {
      isActive = false
    }
  }, [statsReloadKey])

  const openEstimate = (item: HistoryEstimate) => {
    saveEstimateSession(buildSession(item))
    navigate('/resultat')
  }

  const handleDelete = async (item: HistoryEstimate) => {
    const originLabel = item.origin_label ?? 'ce point de départ'
    const destinationLabel = item.dest_label ?? 'cette destination'
    const confirmed = window.confirm(
      `Supprimer l'estimation de « ${originLabel} » à « ${destinationLabel} » ? Le prix réel enregistré sera aussi supprimé.`,
    )

    if (!confirmed) {
      return
    }

    setDeletingId(item.id)
    setActionError(null)

    try {
      await deleteEstimate(item.id)
      if (
        historyData !== null &&
        historyData.items.length === 1 &&
        page > 1
      ) {
        setPage(page - 1)
      }
      setReloadKey((currentKey) => currentKey + 1)
      setStatsReloadKey((currentKey) => currentKey + 1)
    } catch (deleteError) {
      setActionError(getErrorMessage(deleteError))
    } finally {
      setDeletingId(null)
    }
  }

  const total = historyData?.total ?? 0
  const pageSize = historyData?.pageSize ?? HISTORY_PAGE_SIZE
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const hasSearch = debouncedSearch.length > 0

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
            Retrouvez vos estimations et le prix réellement payé, enregistré
            depuis l&apos;écran de résultat.
          </p>
        </div>
        <span className="rounded-full border border-hairline bg-white px-3 py-2 text-xs font-semibold text-muted">
          {total} estimation{total > 1 ? 's' : ''}
        </span>
      </div>

      <div className="mt-6 rounded-2xl border border-hairline bg-white p-3 shadow-card">
        <div className="relative min-w-0">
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
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value)
              setPage(1)
            }}
            maxLength={80}
            placeholder="Rechercher une adresse…"
            className="h-11 w-full rounded-xl border border-hairline bg-canvas pr-3 pl-9 text-sm text-ink placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
          />
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: Clock3,
            label: 'Trajets enregistrés',
            value: stats === null ? '—' : String(stats.trips_count),
          },
          {
            icon: Coins,
            label: 'Dépense moyenne',
            value:
              stats === null || stats.average_actual_price_millimes === null
                ? '—'
                : formatMillimes(
                    Math.round(stats.average_actual_price_millimes),
                  ),
          },
          {
            icon: Route,
            label: 'Distance cumulée',
            value:
              stats === null
                ? '—'
                : stats.total_distance_m > 0
                  ? formatDistance(stats.total_distance_m / 1000)
                  : '0 km',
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
            <span className="flex items-center gap-2 rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold text-navy">
              {isLoading && historyData !== null ? <Spinner size={11} /> : null}
              {total} élément{total > 1 ? 's' : ''}
            </span>
          </div>

          {actionError ? (
            <div className="mt-4">
              <ErrorAlert
                title="Suppression impossible"
                message={actionError}
              />
            </div>
          ) : null}

          {error ? (
            <div className="mt-4">
              <ErrorAlert
                title="Historique indisponible"
                message={error}
                onRetry={() => setReloadKey((currentKey) => currentKey + 1)}
              />
            </div>
          ) : null}

          {isLoading && historyData === null ? (
            <div className="mt-4">
              <HistorySkeleton />
            </div>
          ) : null}

          {historyData !== null && historyData.items.length === 0 && !isLoading ? (
            <HistoryEmptyState hasSearch={hasSearch} />
          ) : null}

          {historyData !== null && historyData.items.length > 0 ? (
            <div className="mt-4 space-y-2">
              {historyData.items.map((item) => (
                <HistoryCard
                  key={item.id}
                  item={item}
                  isDeleting={deletingId === item.id}
                  onOpen={openEstimate}
                  onDelete={(estimate) => {
                    void handleDelete(estimate)
                  }}
                />
              ))}
            </div>
          ) : null}

          {historyData !== null && totalPages > 1 ? (
            <nav
              aria-label="Pagination de l'historique"
              className="mt-4 flex items-center justify-between gap-3 border-t border-hairline pt-4"
            >
              <button
                type="button"
                onClick={() => setPage((currentPage) => currentPage - 1)}
                disabled={page <= 1 || isLoading}
                className="min-h-11 rounded-xl px-3 text-sm font-semibold text-navy transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
              >
                Précédent
              </button>
              <span className="text-xs font-semibold text-muted">
                Page {page} sur {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((currentPage) => currentPage + 1)}
                disabled={page >= totalPages || isLoading}
                className="min-h-11 rounded-xl px-3 text-sm font-semibold text-navy transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
              >
                Suivant
              </button>
            </nav>
          ) : null}
        </section>

        <aside className="rounded-2xl border border-dashed border-[#d4c5ab] bg-[#fffdf7] p-5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#fff0bf] text-[#7a5a00]">
            <Bookmark aria-hidden="true" size={19} />
          </span>
          <h2 className="mt-3 font-display text-base font-bold text-ink">
            Gardez une trace
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            Depuis le résultat d&apos;une estimation, enregistrez le montant
            affiché au taximètre. Il apparaît ici et alimente vos statistiques.
          </p>
          <p className="mt-4 rounded-xl bg-white px-3 py-2.5 text-xs leading-5 text-muted">
            Chaque historique reste lié à ce navigateur. Vider les données du
            site efface la session anonyme et les trajets associés.
          </p>
        </aside>
      </div>
    </div>
  )
}
