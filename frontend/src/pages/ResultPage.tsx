import {
  ArrowRight,
  BookmarkPlus,
  Calculator,
  Check,
  ChevronDown,
  Clock3,
  Info,
  RefreshCw,
  Route,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { useState, lazy, Suspense } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'

import { Spinner } from '../components/Spinner'
import { getErrorMessage, saveTrip } from '../services/api'
import type {
  EstimateSession,
  RequestedSupplements,
} from '../types/api'
import {
  loadEstimateSession,
  persistSavedPrice,
} from '../utils/estimateSession'
import {
  formatDateTime,
  formatDistance,
  formatDuration,
  formatDurationValue,
  formatDistanceValue,
  formatMillimes,
  formatPriceRangeValue,
} from '../utils/format'

const MapView = lazy(() => import('../components/MapView'))

interface BreakdownRowProps {
  label: string
  detail?: string
  amount: string
}

function BreakdownRow({ label, detail, amount }: BreakdownRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{label}</p>
        {detail ? (
          <p className="mt-0.5 text-xs leading-4 text-[#5b6472]">{detail}</p>
        ) : null}
      </div>
      <p className="shrink-0 text-sm font-bold whitespace-nowrap text-ink">
        {amount}
      </p>
    </div>
  )
}

interface MetricCardProps {
  icon: typeof Route
  value: string
  label: string
}

function MetricCard({ icon: Icon, value, label }: MetricCardProps) {
  return (
    <div className="flex min-w-0 flex-col items-center rounded-xl bg-soft px-2 py-3 text-center">
      <span className="grid h-8 w-8 place-items-center rounded-full bg-soft-high text-navy">
        <Icon aria-hidden="true" size={17} />
      </span>
      <span className="mt-1.5 max-w-full truncate font-display text-lg leading-tight font-bold text-ink">
        {value}
      </span>
      <span className="mt-0.5 text-[10px] font-semibold text-[#5b6472]">{label}</span>
    </div>
  )
}

function ResultEmptyState() {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-lg items-center px-4 py-10">
      <div className="w-full rounded-2xl border border-hairline bg-white p-6 text-center shadow-card">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#fff8e1] text-[#8a6500]">
          <Calculator aria-hidden="true" size={27} />
        </span>
        <h1 className="mt-4 font-display text-xl font-bold tracking-tight text-ink">
          Aucune estimation à afficher
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted">
          Renseignez un départ et une destination pour calculer une fourchette de
          prix. Le résultat reste disponible pendant cette session de
          navigation.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-navy px-5 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
        >
          <Calculator aria-hidden="true" size={17} className="text-taxi" />
          Estimer un trajet
        </Link>
      </div>
    </div>
  )
}

interface SaveTripPanelProps {
  estimateId: string
  suggestedMillimes: number
  initialSavedMillimes: number | null
}

type SaveStatus = 'idle' | 'saving' | 'saved'

function parseMillimesInput(value: string): number | null {
  const normalized = value.trim().replace(/\s/g, '').replace(',', '.')

  if (!/^\d{1,9}(?:\.\d{0,3})?$/.test(normalized)) {
    return null
  }

  const [whole = '0', fraction = ''] = normalized.split('.')
  const millimes = Number(whole) * 1000 + Number(fraction.padEnd(3, '0'))

  return Number.isSafeInteger(millimes) &&
    millimes > 0 &&
    millimes <= 2_147_483_647
    ? millimes
    : null
}

function SaveTripPanel({
  estimateId,
  suggestedMillimes,
  initialSavedMillimes,
}: SaveTripPanelProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [priceInput, setPriceInput] = useState('')
  const [status, setStatus] = useState<SaveStatus>(
    initialSavedMillimes === null ? 'idle' : 'saved',
  )
  const [savedMillimes, setSavedMillimes] = useState<number | null>(
    initialSavedMillimes,
  )
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const millimes = parseMillimesInput(priceInput)

    if (millimes === null) {
      setError(
        'Saisissez un prix valide en dinars, avec trois décimales au maximum.',
      )
      return
    }

    setStatus('saving')
    setError(null)

    try {
      await saveTrip({
        estimateId,
        actualPriceMillimes: millimes,
      })
      persistSavedPrice(estimateId, millimes)
      setSavedMillimes(millimes)
      setStatus('saved')
    } catch (saveError) {
      setStatus('idle')
      setError(getErrorMessage(saveError))
    }
  }

  if (status === 'saved') {
    return (
      <div
        role="status"
        className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"
      >
        <p className="flex items-center gap-2 text-sm font-bold text-emerald-950">
          <Check aria-hidden="true" size={18} className="text-origin" />
          Trajet enregistré
        </p>
        <p className="mt-1 text-xs leading-5 text-emerald-900">
          Prix réel conservé :{' '}
          <span className="font-bold">
            {savedMillimes === null ? '—' : formatMillimes(savedMillimes)}
          </span>
          .
        </p>
        <Link
          to="/historique"
          className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 text-xs font-bold text-emerald-900 ring-1 ring-emerald-200 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
        >
          Voir l&apos;historique
          <ArrowRight aria-hidden="true" size={15} />
        </Link>
      </div>
    )
  }

  if (!isOpen) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-describedby="save-trip-help"
          className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-navy shadow-card ring-1 ring-hairline transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
        >
          <BookmarkPlus aria-hidden="true" size={18} />
          Enregistrer le trajet
        </button>
        <p
          id="save-trip-help"
          className="mt-2 text-center text-[11px] leading-4 text-muted"
        >
          Indiquez le montant du taximètre pour conserver le prix réellement
          payé.
        </p>
      </div>
    )
  }

  return (
    <form
      onSubmit={(event) => {
        void handleSubmit(event)
      }}
      className="rounded-2xl border border-hairline bg-white p-4 shadow-card"
    >
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
        <BookmarkPlus aria-hidden="true" size={17} className="text-[#8a6500]" />
        Prix réellement payé
      </h2>
      <p className="mt-1 text-xs leading-5 text-muted">
        Estimation médiane : {formatMillimes(suggestedMillimes)}.
      </p>

      <label
        htmlFor="actual-price"
        className="mt-3 block text-xs font-semibold text-ink"
      >
        Montant affiché au taximètre
      </label>
      <div className="relative mt-1">
        <input
          id="actual-price"
          name="actual-price"
          value={priceInput}
          onChange={(event) => {
            setPriceInput(event.target.value)
            setError(null)
          }}
          inputMode="decimal"
          autoComplete="off"
          maxLength={14}
          placeholder="6,850"
          aria-invalid={error !== null ? true : undefined}
          aria-describedby={
            error === null
              ? 'actual-price-help'
              : 'actual-price-help actual-price-error'
          }
          disabled={status === 'saving'}
          className="h-11 w-full rounded-xl border border-hairline bg-canvas pr-10 pl-3 text-sm font-semibold text-ink placeholder:font-normal placeholder:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy disabled:cursor-wait disabled:opacity-70"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs font-bold text-muted"
        >
          DT
        </span>
      </div>
      <p id="actual-price-help" className="mt-1 text-[11px] leading-4 text-muted">
        Trois décimales maximum, avec une virgule ou un point.
      </p>

      {error ? (
        <p
          id="actual-price-error"
          role="alert"
          className="mt-2 text-xs font-medium text-red-700"
        >
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={status === 'saving'}
          className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-navy px-3 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] disabled:cursor-wait disabled:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
        >
          {status === 'saving' ? (
            <Spinner size={17} />
          ) : (
            <Check aria-hidden="true" size={17} className="text-taxi" />
          )}
          {status === 'saving' ? 'Enregistrement…' : 'Confirmer'}
        </button>
        <button
          type="button"
          onClick={() => {
            setIsOpen(false)
            setError(null)
          }}
          disabled={status === 'saving'}
          className="min-h-11 rounded-xl px-4 text-sm font-semibold text-navy transition-colors hover:bg-soft disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
        >
          Annuler
        </button>
      </div>
    </form>
  )
}

function requestedSupplementLabels(
  requested: RequestedSupplements | undefined,
): readonly string[] {
  if (requested === undefined) {
    return []
  }

  const labels: string[] = []
  if (requested.night) {
    labels.push('Nuit')
  }
  if (requested.airport) {
    labels.push('Aéroport')
  }
  if (requested.luggage_count > 0) {
    labels.push(
      requested.luggage_count === 1
        ? '1 bagage'
        : `${requested.luggage_count} bagages`,
    )
  }
  return labels
}

interface ResultContentProps {
  session: EstimateSession
}

function ResultContent({ session }: ResultContentProps) {
  const { response, origin, destination, requested_at } = session
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(true)

  const surchargeTotal = response.breakdown.surcharges.reduce(
    (sum, surcharge) => sum + surcharge.amount_millimes,
    0,
  )
  const requestedSupplements = requestedSupplementLabels(
    session.requested_supplements,
  )
  const requestedSupplementsLabel = requestedSupplements.join(', ')
  const requestedSupplementsWithoutAmount =
    requestedSupplements.length > 0 &&
    response.breakdown.surcharges.length === 0
  const waitingConfigured = response.breakdown.waiting_part > 0
  const priceRangeLabel = `Fourchette estimée de ${formatMillimes(
    response.price_min,
  )} à ${formatMillimes(response.price_max)}`

  return (
    <div className="mx-auto w-full max-w-[1440px] lg:px-8 lg:py-8">
      <h1 className="sr-only">
        Estimation de {origin.label} à {destination.label}
      </h1>

      <div className="hidden items-center justify-between gap-4 pb-5 lg:flex">
        <div className="flex min-w-0 items-center gap-2 text-xs text-muted">
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
          >
            Accueil
          </Link>
          <span aria-hidden="true">/</span>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded transition-colors hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
          >
            Estimation
          </Link>
          <span aria-hidden="true">/</span>
          <span className="truncate font-semibold text-navy">
            Résultat détaillé
          </span>
        </div>
        <p className="shrink-0 text-xs text-muted">
          Calculée le {formatDateTime(requested_at)}
        </p>
      </div>

      <div className="lg:grid lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-start lg:gap-8">
        <div className="relative z-0 h-[280px] w-full lg:sticky lg:top-24 lg:order-2 lg:h-[calc(100dvh-12rem)] lg:min-h-[480px] lg:overflow-hidden lg:rounded-2xl lg:shadow-card">
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                className="h-full w-full animate-pulse bg-soft-high"
              />
            }
          >
            <MapView
              origin={{ lat: origin.lat, lon: origin.lon }}
              destination={{ lat: destination.lat, lon: destination.lon }}
              route={response.route_geometry.coordinates}
              originLabel={origin.label}
              destinationLabel={destination.label}
            />
          </Suspense>

          <div className="pointer-events-none absolute top-3 right-16 left-3 z-10 rounded-xl bg-white/95 px-3 py-2 shadow-card backdrop-blur">
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-ink">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-origin"
              />
              <span className="max-w-[38%] truncate">{origin.label}</span>
              <span className="shrink-0 text-muted" aria-hidden="true">
                →
              </span>
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full bg-destination"
              />
              <span className="max-w-[38%] truncate">{destination.label}</span>
            </div>
          </div>

          <div className="pointer-events-none absolute bottom-10 left-3 z-10 flex items-center gap-2 rounded-full bg-navy/92 px-3 py-1.5 text-[11px] font-semibold text-white shadow-card backdrop-blur">
            <span className="flex items-center gap-1">
              <Route aria-hidden="true" size={14} className="text-taxi" />
              {formatDistance(response.distance_km)}
            </span>
            <span className="h-1 w-1 rounded-full bg-white/40" aria-hidden="true" />
            <span className="flex items-center gap-1">
              <Clock3 aria-hidden="true" size={14} className="text-taxi" />
              {formatDuration(response.duration_min)}
            </span>
          </div>
        </div>

        <div className="relative z-10 -mt-6 rounded-t-3xl bg-white px-4 pt-4 pb-7 shadow-float lg:order-1 lg:mt-0 lg:rounded-none lg:bg-transparent lg:p-0 lg:shadow-none">
          <div className="mx-auto w-full max-w-lg lg:max-w-none">
            <div className="mb-3 flex justify-center lg:hidden">
              <span
                aria-hidden="true"
                className="h-1.5 w-10 rounded-full bg-soft-high"
              />
            </div>

            <div className="hidden pb-4 lg:block">
              <p className="text-[10px] font-bold tracking-[0.12em] text-muted uppercase">
                Résultat de l&apos;estimation
              </p>
              <h2 className="mt-1 font-display text-[26px] leading-tight font-bold tracking-tight text-ink">
                {origin.label}
                <span className="mx-2 text-[#8a6500]" aria-hidden="true">
                  →
                </span>
                {destination.label}
              </h2>
            </div>

            <section
              aria-label={priceRangeLabel}
              className="rounded-2xl bg-navy p-5 text-white shadow-navy"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.1em] text-[#d9deea] uppercase">
                  <ShieldCheck
                    aria-hidden="true"
                    size={15}
                    className="text-taxi"
                  />
                  Tarif estimé au compteur
                </p>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white/90">
                  TND
                </span>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="font-display text-[36px] leading-none font-bold tracking-[-0.03em] whitespace-nowrap sm:text-[42px]">
                  {formatPriceRangeValue(
                    response.price_min,
                    response.price_max,
                  )}
                </span>
                <span className="rounded-lg bg-taxi px-2 py-1 font-display text-base leading-none font-bold text-navy">
                  DT
                </span>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-3 text-xs">
                <span className="text-[#d9deea]">Médiane estimée</span>
                <span className="font-bold text-white">
                  {formatMillimes(response.breakdown.total)}
                </span>
              </div>
              <p className="mt-2 text-[11px] leading-4 text-[#aeb6c8]">
                Estimation indicative. Le taximètre du véhicule fait foi.
              </p>
            </section>

            <div className="mt-3 grid grid-cols-3 gap-2.5">
              <MetricCard
                icon={Route}
                value={formatDistanceValue(response.distance_km)}
                label="Kilomètres"
              />
              <MetricCard
                icon={Clock3}
                value={formatDurationValue(response.duration_min)}
                label="Minutes"
              />
              <MetricCard
                icon={Calculator}
                value={
                  surchargeTotal > 0
                    ? formatMillimes(surchargeTotal)
                    : requestedSupplementsWithoutAmount
                      ? '—'
                      : 'Aucun'
                }
                label="Suppléments"
              />
            </div>

            <div className="mt-4 overflow-hidden rounded-2xl bg-soft">
              <button
                type="button"
                onClick={() => setIsBreakdownOpen((isOpen) => !isOpen)}
                aria-expanded={isBreakdownOpen}
                aria-controls="fare-breakdown"
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-inset"
              >
                <span className="flex items-center gap-2">
                  <Calculator
                    aria-hidden="true"
                    size={18}
                    className="text-[#8a6500]"
                  />
                  <span className="text-sm font-bold text-ink">
                    Détail du calcul
                  </span>
                </span>
                <ChevronDown
                  aria-hidden="true"
                  size={19}
                  className={`shrink-0 text-muted transition-transform ${
                    isBreakdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isBreakdownOpen ? (
                <div
                  id="fare-breakdown"
                  className="border-t border-white/70 px-4 pt-1 pb-3"
                >
                  <div className="divide-y divide-white/80">
                    <BreakdownRow
                      label="Prise en charge initiale"
                      detail="Déclenchement du compteur"
                      amount={formatMillimes(
                        response.breakdown.base_fare,
                      )}
                    />
                    <BreakdownRow
                      label="Tarif distance parcourue"
                      detail={`${formatDistance(response.distance_km)} parcourus`}
                      amount={formatMillimes(
                        response.breakdown.distance_part,
                      )}
                    />
                    <BreakdownRow
                      label="Temps d'attente et ralentissements"
                      detail={
                        waitingConfigured
                          ? 'Selon le barème en vigueur'
                          : 'Non inclus dans le barème actuel'
                      }
                      amount={formatMillimes(
                        response.breakdown.waiting_part,
                      )}
                    />
                    {response.breakdown.surcharges.length > 0 ? (
                      response.breakdown.surcharges.map((surcharge) => (
                        <BreakdownRow
                          key={surcharge.label}
                          label={surcharge.label}
                          amount={formatMillimes(
                            surcharge.amount_millimes,
                          )}
                        />
                      ))
                    ) : (
                      <BreakdownRow
                        label="Suppléments"
                        detail={
                          requestedSupplementsWithoutAmount
                            ? `Demandés : ${requestedSupplementsLabel} — non configurés dans le barème`
                            : 'Aucun supplément appliqué'
                        }
                        amount="—"
                      />
                    )}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-soft-high px-3 py-2.5">
                    <span className="text-xs font-bold text-ink">
                      Total estimé médian
                    </span>
                    <span className="font-display text-base font-bold whitespace-nowrap text-[#8a6500]">
                      {formatMillimes(response.breakdown.total)}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>

            {response.warnings.length > 0 ? (
              <section
                aria-labelledby="warnings-title"
                className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4"
              >
                <h2
                  id="warnings-title"
                  className="flex items-center gap-2 text-sm font-bold text-amber-950"
                >
                  <TriangleAlert
                    aria-hidden="true"
                    size={17}
                    className="shrink-0 text-warning"
                  />
                  À prendre en compte
                </h2>
                <ul className="mt-2 space-y-1.5 text-xs leading-5 text-amber-900">
                  {response.warnings.map((warning) => (
                    <li key={warning} className="flex gap-2">
                      <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-warning" />
                      <span>{warning}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-canvas p-3 text-xs leading-5 text-muted">
              <Info
                aria-hidden="true"
                size={15}
                className="mt-0.5 shrink-0 text-[#8a6500]"
              />
              <p>
                Estimation indicative basée sur le barème officiel et un
                itinéraire théorique. Le montant définitif affiché au taximètre
                fait seule foi.
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              <Link
                to="/"
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
              >
                <RefreshCw
                  aria-hidden="true"
                  size={18}
                  className="text-taxi"
                />
                Nouvelle estimation
              </Link>
              <SaveTripPanel
                estimateId={response.estimate_id}
                suggestedMillimes={response.breakdown.total}
                initialSavedMillimes={session.saved_price_millimes ?? null}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function ResultPage() {
  const [session] = useState<EstimateSession | null>(() =>
    loadEstimateSession(),
  )

  if (!session) {
    return <ResultEmptyState />
  }

  return <ResultContent session={session} />
}
