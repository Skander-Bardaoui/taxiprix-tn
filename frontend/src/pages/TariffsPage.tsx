import {
  ArrowRight,
  CalendarDays,
  Clock3,
  Coins,
  Gauge,
  Hourglass,
  Info,
  Ruler,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { ErrorAlert } from '../components/ErrorAlert'
import { Skeleton } from '../components/Skeleton'
import { useTariffs } from '../hooks/useTariffs'
import type { Tariffs } from '../types/api'
import {
  formatIsoDate,
  formatMillimes,
  formatMultiplier,
  formatStepDistance,
  formatTariffTime,
} from '../utils/format'

interface TariffCardProps {
  icon: typeof Coins
  eyebrow: string
  value: string
  unit?: string
  description: string
  detail?: string
}

function TariffCard({
  icon: Icon,
  eyebrow,
  value,
  unit,
  description,
  detail,
}: TariffCardProps) {
  return (
    <div className="flex h-full flex-col rounded-2xl border border-hairline bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">
          {eyebrow}
        </p>
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-soft text-navy">
          <Icon aria-hidden="true" size={18} />
        </span>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-1.5">
        <span className="font-display text-[28px] leading-none font-bold tracking-tight text-ink">
          {value}
        </span>
        {unit ? (
          <span className="text-xs font-bold text-muted">{unit}</span>
        ) : null}
      </div>
      <p className="mt-3 text-sm leading-5 text-muted">{description}</p>
      {detail ? (
        <p className="mt-auto pt-3 text-xs leading-5 font-medium text-[#8a6500]">
          {detail}
        </p>
      ) : null}
    </div>
  )
}

function TariffsSkeleton() {
  return (
    <div aria-label="Chargement des tarifs" role="status" className="mt-6">
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="rounded-2xl border border-hairline bg-white p-5 shadow-card"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-9 w-9 rounded-xl" />
            </div>
            <Skeleton className="mt-5 h-8 w-36" />
            <Skeleton className="mt-4 h-4 w-full" />
            <Skeleton className="mt-2 h-4 w-3/4" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Skeleton className="h-56 rounded-2xl" />
        <Skeleton className="h-56 rounded-2xl" />
      </div>
      <span className="sr-only">Chargement des tarifs en cours…</span>
    </div>
  )
}

function TariffsContent({ tariffs }: { tariffs: Tariffs }) {
  const perKmMillimes =
    tariffs.step_meters > 0
      ? Math.round((tariffs.step_millimes / tariffs.step_meters) * 1000)
      : null
  const waitingConfigured =
    tariffs.waiting_millimes_per_step !== null &&
    tariffs.waiting_step_seconds !== null

  return (
    <>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-hairline bg-white px-4 py-3 text-xs text-muted shadow-card">
        <span className="flex items-center gap-1.5">
          <CalendarDays aria-hidden="true" size={14} />
          Mise à jour&nbsp;: {formatIsoDate(tariffs.last_update)}
        </span>
        <span className="flex items-center gap-1.5">
          <Coins aria-hidden="true" size={14} />
          Devise&nbsp;: {tariffs.currency}
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-emerald-800">
          <span className="h-2 w-2 rounded-full bg-origin" aria-hidden="true" />
          Données fournies par l&apos;API
        </span>
      </div>

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        <TariffCard
          icon={Coins}
          eyebrow="Prise en charge"
          value={formatMillimes(tariffs.base_fare_millimes)}
          description="Montant appliqué au déclenchement du compteur, avant le calcul de la distance."
        />
        <TariffCard
          icon={Ruler}
          eyebrow="Tarif de distance"
          value={formatMillimes(tariffs.step_millimes)}
          unit={`/ ${formatStepDistance(tariffs.step_meters)}`}
          description={`Chaque pas de ${formatStepDistance(tariffs.step_meters)} parcouru ajoute ce montant au prix.`}
          detail={
            perKmMillimes !== null
              ? `Soit environ ${formatMillimes(perKmMillimes)} par kilomètre.`
              : undefined
          }
        />
        <TariffCard
          icon={Hourglass}
          eyebrow="Temps d'attente"
          value={
            waitingConfigured &&
            tariffs.waiting_millimes_per_step !== null &&
            tariffs.waiting_step_seconds !== null
              ? formatMillimes(tariffs.waiting_millimes_per_step)
              : 'Non configuré'
          }
          unit={
            waitingConfigured && tariffs.waiting_step_seconds !== null
              ? `/ ${tariffs.waiting_step_seconds} s`
              : undefined
          }
          description={
            waitingConfigured
              ? "Montant ajouté par intervalle d'attente ou de marche lente."
              : "Le tarif d'attente n'est pas vérifié : aucun frais d'attente n'est inclus dans l'estimation."
          }
          detail={
            waitingConfigured
              ? 'Appliqué selon le barème en vigueur.'
              : 'Un avertissement est affiché sur chaque estimation.'
          }
        />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">
                Fourchette d&apos;estimation
              </p>
              <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-ink">
                Facteurs appliqués au total
              </h2>
            </div>
            <span className="rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold text-navy">
              TND
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-soft p-3">
              <p className="text-[10px] font-bold text-[#5b6472] uppercase">
                Bas de fourchette
              </p>
              <p className="mt-1 font-display text-xl font-bold text-ink">
                {formatMultiplier(tariffs.range_factor_min)}
              </p>
            </div>
            <div className="rounded-xl bg-soft p-3">
              <p className="text-[10px] font-bold text-[#5b6472] uppercase">
                Haut de fourchette
              </p>
              <p className="mt-1 font-display text-xl font-bold text-ink">
                {formatMultiplier(tariffs.range_factor_max)}
              </p>
            </div>
          </div>

          <p className="mt-4 text-sm leading-6 text-muted">
            Le total calculé est multiplié par ces facteurs pour produire la
            fourchette affichée. La valeur basse et la valeur haute ne
            constituent pas des tarifs fixes.
          </p>
        </section>

        <section className="rounded-2xl border border-hairline bg-white p-5 shadow-card">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold tracking-[0.1em] text-muted uppercase">
                Durée du trajet
              </p>
              <h2 className="mt-1 font-display text-lg font-bold tracking-tight text-ink">
                Multiplicateurs horaires
              </h2>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#fff8e1] text-[#8a6500]">
              <Clock3 aria-hidden="true" size={18} />
            </span>
          </div>

          {tariffs.traffic_multipliers.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {tariffs.traffic_multipliers.map((period) => (
                <li
                  key={`${period.start}-${period.end}`}
                  className="flex items-center justify-between gap-3 rounded-xl bg-soft px-3 py-2.5"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <Clock3
                      aria-hidden="true"
                      size={15}
                      className="text-muted"
                    />
                    {formatTariffTime(period.start)} –{' '}
                    {formatTariffTime(period.end)}
                  </span>
                  <span className="rounded-full bg-navy px-2.5 py-1 font-display text-xs font-bold text-taxi">
                    {formatMultiplier(period.multiplier)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 rounded-xl bg-soft px-3 py-2.5 text-sm text-muted">
              Aucune période de majoration n&apos;est configurée.
            </p>
          )}

          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-muted">
            <Info
              aria-hidden="true"
              size={15}
              className="mt-0.5 shrink-0 text-[#8a6500]"
            />
            Ces plages allongent la durée estimée. Le prix restant fondé sur la
            distance, elles ne modifient pas directement le tarif.
          </p>
        </section>
      </div>

      {!waitingConfigured ? (
        <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <TriangleAlert
            aria-hidden="true"
            size={18}
            className="mt-0.5 shrink-0 text-warning"
          />
          <div>
            <p className="text-sm font-bold text-amber-950">
              Tarif d&apos;attente non vérifié
            </p>
            <p className="mt-1 text-xs leading-5 text-amber-900">
              Le barème actuel ne configure pas les frais d&apos;attente. Ils
              sont donc ignorés et une mention est ajoutée au résultat de chaque
              estimation.
            </p>
          </div>
        </div>
      ) : null}

      <section className="mt-5 flex flex-col gap-5 rounded-2xl bg-navy p-5 text-white shadow-navy md:flex-row md:items-center md:justify-between md:p-6">
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-taxi text-navy">
            <ShieldCheck aria-hidden="true" size={22} />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Le compteur reste la référence
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#c8cedd]">
              TaxiPrix TN fournit une estimation indicative. Le montant
              définitif est celui affiché par le taximètre du véhicule au terme
              de la course.
            </p>
          </div>
        </div>
        <Link
          to="/"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-taxi px-4 text-sm font-bold text-navy shadow-taxi transition-colors hover:bg-[#ffcd3c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-navy"
        >
          Estimer une course
          <ArrowRight aria-hidden="true" size={17} />
        </Link>
      </section>
    </>
  )
}

export function TariffsPage() {
  const { tariffs, isLoading, error, reload } = useTariffs()

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 lg:px-8 lg:py-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-[#fff8e1] px-2.5 py-1 text-[10px] font-bold tracking-[0.1em] text-[#7a5a00] uppercase">
            <ShieldCheck aria-hidden="true" size={13} />
            Barème tarifaire
          </p>
          <h1 className="mt-3 font-display text-[28px] leading-tight font-bold tracking-tight text-ink lg:text-[34px]">
            Tarifs &amp; réglementation
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted">
            Consultez les montants appliqués par TaxiPrix TN pour estimer une
            course en taxi individuel en Tunisie.
          </p>
        </div>
        <span className="hidden h-11 w-11 place-items-center rounded-xl bg-soft text-navy lg:grid">
          <Gauge aria-hidden="true" size={22} />
        </span>
      </div>

      {isLoading ? <TariffsSkeleton /> : null}

      {!isLoading && error ? (
        <div className="mt-6">
          <ErrorAlert
            title="Tarifs indisponibles"
            message={error}
            onRetry={reload}
          />
        </div>
      ) : null}

      {!isLoading && !error && tariffs ? (
        <TariffsContent tariffs={tariffs} />
      ) : null}
    </div>
  )
}
