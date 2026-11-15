import {
  ArrowDownUp,
  ArrowRight,
  Briefcase,
  Calculator,
  Info,
  LocateFixed,
  MapPinned,
  Minus,
  Moon,
  Plane,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'

import { ErrorAlert } from '../components/ErrorAlert'
import type { WaypointKind } from '../components/MapView'
import { PlaceAutocomplete } from '../components/PlaceAutocomplete'
import { Spinner } from '../components/Spinner'
import {
  createEstimate,
  getErrorMessage,
  reverseGeocode,
  searchLocations,
} from '../services/api'
import type { Coordinates, GeocodeResult, SelectedPlace } from '../types/api'
import { saveEstimateSession } from '../utils/estimateSession'

const MapView = lazy(() => import('../components/MapView'))

interface WaypointState {
  query: string
  place: SelectedPlace | null
}

const EMPTY_WAYPOINT: WaypointState = { query: '', place: null }

const QUICK_DESTINATIONS = [
  'Aéroport Tunis-Carthage',
  'La Marsa Plage',
  'Les Berges du Lac 2',
  'Ennasr 2',
] as const

const TUNISIA_BOUNDS = {
  minLat: 30.23,
  maxLat: 37.54,
  minLon: 7.49,
  maxLon: 11.6,
} as const

function isInsideTunisia(lat: number, lon: number): boolean {
  return (
    lat >= TUNISIA_BOUNDS.minLat &&
    lat <= TUNISIA_BOUNDS.maxLat &&
    lon >= TUNISIA_BOUNDS.minLon &&
    lon <= TUNISIA_BOUNDS.maxLon
  )
}

function formatMapPoint(coordinates: Coordinates): string {
  const lat = coordinates.lat.toFixed(5).replace('.', ',')
  const lon = coordinates.lon.toFixed(5).replace('.', ',')
  return `Point sur la carte (${lat}, ${lon})`
}

interface SurchargeCheckboxProps {
  icon: typeof Moon
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

function SurchargeCheckbox({
  icon: Icon,
  label,
  checked,
  onChange,
}: SurchargeCheckboxProps) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-[11px] font-semibold transition-colors focus-within:ring-2 focus-within:ring-navy focus-within:ring-offset-1 sm:gap-2 sm:px-2.5 sm:text-xs ${
        checked
          ? 'border-taxi bg-[#fff8e1] text-ink'
          : 'border-hairline bg-white text-navy hover:border-taxi'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 shrink-0 accent-[#8a6500]"
      />
      <Icon
        aria-hidden="true"
        size={14}
        className="hidden shrink-0 text-[#8a6500] sm:block"
      />
      <span className="truncate">{label}</span>
    </label>
  )
}

interface WaypointToolButtonProps {
  icon: typeof MapPinned
  label: string
  ariaLabel: string
  onClick: () => void
  isActive?: boolean
  isLoading?: boolean
  disabled?: boolean
}

function WaypointToolButton({
  icon: Icon,
  label,
  ariaLabel,
  onClick,
  isActive,
  isLoading = false,
  disabled = false,
}: WaypointToolButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-pressed={isActive}
      disabled={disabled}
      className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-[11px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-1 disabled:cursor-wait disabled:opacity-70 ${
        isActive
          ? 'border-taxi bg-taxi text-navy'
          : 'border-hairline bg-white text-navy hover:border-taxi hover:bg-[#fff8e1]'
      }`}
    >
      {isLoading ? (
        <Spinner size={15} />
      ) : (
        <Icon aria-hidden="true" size={15} className="shrink-0" />
      )}
      <span className="truncate">{label}</span>
    </button>
  )
}

export function EstimatePage() {
  const navigate = useNavigate()
  const [origin, setOrigin] = useState<WaypointState>(EMPTY_WAYPOINT)
  const [destination, setDestination] =
    useState<WaypointState>(EMPTY_WAYPOINT)
  const [isLocating, setIsLocating] = useState(false)
  const [locationError, setLocationError] = useState<string | null>(null)
  const [quickDestination, setQuickDestination] = useState<string | null>(null)
  const [quickError, setQuickError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [forceNight, setForceNight] = useState(false)
  const [forceAirport, setForceAirport] = useState(false)
  const [hasLuggage, setHasLuggage] = useState(false)
  const [luggageCount, setLuggageCount] = useState(1)
  const [mapPickTarget, setMapPickTarget] = useState<WaypointKind | null>(null)
  const [isResolvingPick, setIsResolvingPick] = useState(false)
  const [pickError, setPickError] = useState<string | null>(null)
  const quickSearchController = useRef<AbortController | null>(null)
  const pickController = useRef<AbortController | null>(null)

  useEffect(() => {
    return () => {
      quickSearchController.current?.abort()
      pickController.current?.abort()
    }
  }, [])

  const cancelPickResolution = () => {
    pickController.current?.abort()
    pickController.current = null
    setIsResolvingPick(false)
  }

  const setWaypointPlace = (kind: WaypointKind, place: SelectedPlace) => {
    if (kind === 'origin') {
      setOrigin({ query: place.label, place })
      return
    }
    setDestination({ query: place.label, place })
  }

  const updateOriginQuery = (query: string) => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setOrigin({ query, place: null })
    setFormError(null)
  }

  const updateDestinationQuery = (query: string) => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setDestination({ query, place: null })
    setFormError(null)
  }

  const selectOrigin = (place: GeocodeResult) => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setOrigin({ query: place.label, place })
    setFormError(null)
  }

  const selectDestination = (place: GeocodeResult) => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setDestination({ query: place.label, place })
    setFormError(null)
  }

  const swapWaypoints = () => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setOrigin(destination)
    setDestination(origin)
    setFormError(null)
    setLocationError(null)
    setQuickError(null)
  }

  const applyMapSelection = async (
    kind: WaypointKind,
    coordinates: Coordinates,
  ) => {
    cancelPickResolution()
    const controller = new AbortController()
    pickController.current = controller

    const fallbackPlace: SelectedPlace = {
      label: formatMapPoint(coordinates),
      lat: coordinates.lat,
      lon: coordinates.lon,
    }
    setWaypointPlace(kind, fallbackPlace)
    setFormError(null)
    setPickError(null)
    setIsResolvingPick(true)

    try {
      const result = await reverseGeocode(coordinates, controller.signal)
      if (controller.signal.aborted || result === null) {
        return
      }

      const resolvedPlace: SelectedPlace = {
        label: result.label,
        lat: coordinates.lat,
        lon: coordinates.lon,
      }
      const updateWaypoint = (
        current: WaypointState,
      ): WaypointState => {
        if (
          current.place?.lat !== coordinates.lat ||
          current.place?.lon !== coordinates.lon
        ) {
          return current
        }
        return { query: resolvedPlace.label, place: resolvedPlace }
      }

      if (kind === 'origin') {
        setOrigin(updateWaypoint)
      } else {
        setDestination(updateWaypoint)
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        return
      }
      setPickError(
        "L'adresse de ce point n'a pas pu être retrouvée. Les coordonnées restent utilisables.",
      )
    } finally {
      if (pickController.current === controller) {
        pickController.current = null
        setIsResolvingPick(false)
      }
    }
  }

  const toggleMapPick = (kind: WaypointKind) => {
    cancelPickResolution()
    setPickError(null)
    setMapPickTarget((current) => (current === kind ? null : kind))
  }

  const handleMapPick = (coordinates: Coordinates) => {
    if (mapPickTarget === null) {
      return
    }
    if (!isInsideTunisia(coordinates.lat, coordinates.lon)) {
      setPickError(
        'Le point sélectionné doit se situer en Tunisie. Touchez la carte à nouveau.',
      )
      return
    }

    setMapPickTarget(null)
    void applyMapSelection(mapPickTarget, coordinates)
  }

  const handleMarkerMove = (
    kind: WaypointKind,
    coordinates: Coordinates,
  ) => {
    setMapPickTarget(null)
    if (!isInsideTunisia(coordinates.lat, coordinates.lon)) {
      setPickError(
        'Le repère doit rester en Tunisie. Déplacez-le à nouveau.',
      )
      return
    }
    void applyMapSelection(kind, coordinates)
  }

  const useCurrentLocation = () => {
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    setLocationError(null)

    if (!('geolocation' in navigator)) {
      setLocationError(
        "La géolocalisation n'est pas disponible dans ce navigateur.",
      )
      return
    }

    setIsLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords
        if (!isInsideTunisia(latitude, longitude)) {
          setLocationError(
            'Votre position semble se trouver en dehors de la Tunisie.',
          )
          setIsLocating(false)
          return
        }

        setOrigin({
          query: 'Ma position actuelle',
          place: {
            label: 'Ma position actuelle',
            lat: latitude,
            lon: longitude,
          },
        })
        setFormError(null)
        setIsLocating(false)
      },
      (geolocationError) => {
        const messages: Record<number, string> = {
          1: "L'accès à votre position a été refusé. Autorisez la géolocalisation dans votre navigateur.",
          2: 'Votre position est momentanément indisponible.',
          3: "La recherche de votre position a expiré. Réessayez dans un instant.",
        }
        setLocationError(
          messages[geolocationError.code] ??
            "Impossible de récupérer votre position.",
        )
        setIsLocating(false)
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    )
  }

  const chooseQuickDestination = async (label: string) => {
    quickSearchController.current?.abort()
    cancelPickResolution()
    setMapPickTarget(null)
    setPickError(null)
    const controller = new AbortController()
    quickSearchController.current = controller

    setQuickDestination(label)
    setQuickError(null)

    try {
      const results = await searchLocations(label, controller.signal)
      const firstResult = results[0]

      if (!firstResult) {
        setQuickError(`Aucune adresse trouvée pour « ${label} ».`)
        return
      }

      setDestination({ query: firstResult.label, place: firstResult })
      setFormError(null)
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return
      }
      setQuickError(getErrorMessage(error))
    } finally {
      if (!controller.signal.aborted) {
        setQuickDestination(null)
      }
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    if (!origin.place || !destination.place) {
      setFormError(
        'Sélectionnez une adresse proposée pour le départ et la destination.',
      )
      return
    }

    if (
      origin.place.lat === destination.place.lat &&
      origin.place.lon === destination.place.lon
    ) {
      setFormError(
        'Le point de départ et la destination doivent être différents.',
      )
      return
    }

    setIsSubmitting(true)

    try {
      const response = await createEstimate({
        origin: { lat: origin.place.lat, lon: origin.place.lon },
        destination: {
          lat: destination.place.lat,
          lon: destination.place.lon,
        },
        origin_label: origin.place.label,
        dest_label: destination.place.label,
        ...(forceNight ? { force_night_surcharge: true } : {}),
        ...(forceAirport ? { force_airport_surcharge: true } : {}),
        ...(hasLuggage ? { luggage_count: luggageCount } : {}),
      })

      saveEstimateSession({
        response,
        origin: origin.place,
        destination: destination.place,
        requested_at: new Date().toISOString(),
        saved_price_millimes: null,
        requested_supplements: {
          night: forceNight,
          airport: forceAirport,
          luggage_count: hasLuggage ? luggageCount : 0,
        },
      })
      navigate('/resultat')
    } catch (error) {
      setFormError(getErrorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] lg:px-8 lg:py-8">
      <div className="lg:grid lg:grid-cols-[minmax(380px,440px)_minmax(0,1fr)] lg:items-start lg:gap-7">
        <div className="relative z-0 h-[32dvh] min-h-[230px] max-h-[320px] w-full lg:sticky lg:top-24 lg:order-2 lg:h-[calc(100dvh-8rem)] lg:max-h-none lg:min-h-[520px] lg:overflow-hidden lg:rounded-2xl lg:shadow-card">
          <Suspense
            fallback={
              <div
                aria-hidden="true"
                className="h-full w-full animate-pulse bg-soft-high"
              />
            }
          >
            <MapView
              origin={
                origin.place
                  ? { lat: origin.place.lat, lon: origin.place.lon }
                  : null
              }
              destination={
                destination.place
                  ? { lat: destination.place.lat, lon: destination.place.lon }
                  : null
              }
              originLabel={origin.place?.label}
              destinationLabel={destination.place?.label}
              picking={mapPickTarget}
              onMapPick={handleMapPick}
              onMarkerMove={handleMarkerMove}
            />
          </Suspense>
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-semibold text-navy shadow-card backdrop-blur">
            <span
              className="h-2 w-2 rounded-full bg-origin"
              aria-hidden="true"
            />
            Tunisie · Carte OpenStreetMap
          </div>

          {mapPickTarget ? (
            <div className="absolute inset-x-3 bottom-3 z-10 flex justify-center">
              <div className="flex max-w-full items-center gap-2 rounded-xl bg-navy/95 px-3 py-2 text-xs font-semibold text-white shadow-float">
                <MapPinned
                  aria-hidden="true"
                  size={15}
                  className="shrink-0 text-taxi"
                />
                <p className="min-w-0">
                  Touchez la carte pour placer{' '}
                  {mapPickTarget === 'origin' ? 'le départ' : 'la destination'}.
                </p>
                <button
                  type="button"
                  onClick={() => setMapPickTarget(null)}
                  aria-label="Annuler la sélection sur la carte"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-white transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi"
                >
                  <X aria-hidden="true" size={16} />
                </button>
              </div>
            </div>
          ) : isResolvingPick ? (
            <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex justify-center">
              <div className="flex items-center gap-2 rounded-full bg-white/95 px-3 py-2 text-xs font-semibold text-navy shadow-card backdrop-blur">
                <Spinner size={14} />
                Recherche de l&apos;adresse du point…
              </div>
            </div>
          ) : null}
        </div>

        <section className="relative z-10 mx-4 -mt-6 rounded-2xl border border-white/70 bg-white p-4 shadow-float sm:mx-auto sm:max-w-lg sm:p-5 lg:order-1 lg:mx-0 lg:mt-0 lg:max-w-none lg:border-0 lg:p-6 lg:shadow-card">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-[#fff8e1] text-[#8a6500]">
                <Calculator aria-hidden="true" size={19} />
              </span>
              <div>
                <h1 className="font-display text-[20px] leading-tight font-bold tracking-tight text-ink lg:text-[22px]">
                  Planifier votre course
                </h1>
                <p className="mt-0.5 text-xs text-muted">
                  Estimation basée sur le barème officiel
                </p>
              </div>
            </div>
            <span className="hidden shrink-0 rounded-full bg-soft px-2.5 py-1 text-[10px] font-bold tracking-wide text-navy uppercase sm:inline-block">
              Barème<span className="hidden sm:inline"> officiel</span>
            </span>
          </div>

          {locationError ? (
            <div className="mb-3">
              <ErrorAlert
                title="Position indisponible"
                message={locationError}
                onRetry={useCurrentLocation}
              />
            </div>
          ) : null}

          {pickError ? (
            <div className="mb-3">
              <ErrorAlert title="Sélection sur la carte" message={pickError} />
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate>
            <div className="rounded-2xl bg-soft p-2">
              <div className="relative">
                <div className="absolute top-[2.7rem] bottom-[2.7rem] left-[27px] w-px bg-[#cbd5e1]" />
                <div className="space-y-1.5">
                  <PlaceAutocomplete
                    id="origin"
                    label="Départ"
                    tone="origin"
                    value={origin.query}
                    selectedPlace={origin.place}
                    placeholder="Avenue Habib Bourguiba"
                    onChange={updateOriginQuery}
                    onSelect={selectOrigin}
                    isLocating={isLocating}
                    isPickingOnMap={mapPickTarget === 'origin'}
                  />
                  <PlaceAutocomplete
                    id="destination"
                    label="Destination"
                    tone="destination"
                    value={destination.query}
                    selectedPlace={destination.place}
                    placeholder="Aéroport Tunis-Carthage"
                    onChange={updateDestinationQuery}
                    onSelect={selectDestination}
                    isPickingOnMap={mapPickTarget === 'destination'}
                  />
                </div>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <WaypointToolButton
                  icon={MapPinned}
                  label={mapPickTarget === 'origin' ? 'Annuler' : 'Carte départ'}
                  ariaLabel={
                    mapPickTarget === 'origin'
                      ? 'Annuler la sélection du départ sur la carte'
                      : 'Carte départ : choisir le départ sur la carte'
                  }
                  onClick={() => toggleMapPick('origin')}
                  isActive={mapPickTarget === 'origin'}
                />
                <WaypointToolButton
                  icon={MapPinned}
                  label={
                    mapPickTarget === 'destination' ? 'Annuler' : 'Carte arrivée'
                  }
                  ariaLabel={
                    mapPickTarget === 'destination'
                      ? 'Annuler la sélection de la destination sur la carte'
                      : 'Carte arrivée : choisir la destination sur la carte'
                  }
                  onClick={() => toggleMapPick('destination')}
                  isActive={mapPickTarget === 'destination'}
                />
                <WaypointToolButton
                  icon={LocateFixed}
                  label={isLocating ? 'Localisation…' : 'Ma position'}
                  ariaLabel={
                    isLocating
                      ? 'Localisation… du point de départ'
                      : 'Ma position : utiliser la position actuelle comme départ'
                  }
                  onClick={useCurrentLocation}
                  isLoading={isLocating}
                  disabled={isLocating}
                />
                <WaypointToolButton
                  icon={ArrowDownUp}
                  label="Inverser"
                  ariaLabel="Inverser le départ et la destination"
                  onClick={swapWaypoints}
                />
              </div>
            </div>

            <div className="mt-4">
              <p className="text-[10px] font-bold tracking-[0.09em] text-muted uppercase">
                Destinations fréquentes
              </p>
              <div className="no-scrollbar mt-2 flex gap-2 overflow-x-auto pb-0.5">
                {QUICK_DESTINATIONS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      void chooseQuickDestination(label)
                    }}
                    disabled={quickDestination !== null}
                    className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-canvas px-3 text-xs font-semibold text-navy transition-colors hover:border-taxi hover:bg-[#fff8e1] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
                  >
                    {quickDestination === label ? (
                      <Spinner size={13} />
                    ) : (
                      <MapPinned aria-hidden="true" size={14} />
                    )}
                    {label}
                  </button>
                ))}
              </div>
              {quickError ? (
                <p role="alert" className="mt-2 text-xs font-medium text-red-700">
                  {quickError}
                </p>
              ) : null}
            </div>

            <fieldset className="mt-4 rounded-2xl border border-hairline bg-canvas p-3">
              <legend className="px-1 text-[10px] font-bold tracking-[0.09em] text-muted uppercase">
                Suppléments à forcer
              </legend>
              <div className="grid grid-cols-3 gap-1.5">
                <SurchargeCheckbox
                  icon={Moon}
                  label="Nuit"
                  checked={forceNight}
                  onChange={setForceNight}
                />
                <SurchargeCheckbox
                  icon={Plane}
                  label="Aéroport"
                  checked={forceAirport}
                  onChange={setForceAirport}
                />
                <SurchargeCheckbox
                  icon={Briefcase}
                  label="Bagages"
                  checked={hasLuggage}
                  onChange={setHasLuggage}
                />
              </div>

              {hasLuggage ? (
                <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-hairline bg-white px-3 py-1">
                  <span className="text-xs font-semibold text-ink">
                    Bagages de plus de 10 kg
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setLuggageCount((count) => Math.max(1, count - 1))
                      }
                      disabled={luggageCount <= 1}
                      aria-label="Retirer un bagage"
                      className="grid h-11 w-11 place-items-center rounded-lg text-navy transition-colors hover:bg-soft disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
                    >
                      <Minus aria-hidden="true" size={16} />
                    </button>
                    <output
                      aria-live="polite"
                      aria-label={`Nombre de bagages de plus de 10 kg : ${luggageCount}`}
                      className="min-w-7 text-center font-display text-base font-bold text-ink"
                    >
                      {luggageCount}
                    </output>
                    <button
                      type="button"
                      onClick={() => setLuggageCount((count) => count + 1)}
                      aria-label="Ajouter un bagage"
                      className="grid h-11 w-11 place-items-center rounded-lg text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy"
                    >
                      <Plus aria-hidden="true" size={16} />
                    </button>
                  </div>
                </div>
              ) : null}

              <p className="mt-2 px-1 text-[10px] leading-4 text-muted">
                Détectés automatiquement : nuit 21 h–5 h (+50 %), départ
                d&apos;aéroport (+4,500 DT). Cochez pour forcer. Bagages :
                1,000 DT par pièce de plus de 10 kg.
              </p>
            </fieldset>

            <div className="mt-4 flex items-start gap-2 rounded-xl bg-canvas px-3 py-2.5 text-xs leading-5 text-muted">
              <Info
                aria-hidden="true"
                size={15}
                className="mt-0.5 shrink-0 text-[#8a6500]"
              />
              <p>
                Le prix est calculé à partir des tarifs officiels configurés en
                dinars tunisiens. Aucun paiement n&apos;est effectué.
              </p>
            </div>

            {formError ? (
              <div className="mt-3">
                <ErrorAlert
                  title="Estimation impossible"
                  message={formError}
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-4 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-navy px-4 text-sm font-bold text-white shadow-navy transition-colors hover:bg-[#12192b] disabled:cursor-wait disabled:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-taxi focus-visible:ring-offset-2"
            >
              {isSubmitting ? (
                <Spinner size={19} />
              ) : (
                <Calculator aria-hidden="true" size={19} className="text-taxi" />
              )}
              <span>
                {isSubmitting ? 'Estimation en cours…' : 'Estimer le prix'}
              </span>
              {!isSubmitting ? (
                <ArrowRight
                  aria-hidden="true"
                  size={18}
                  className="text-taxi"
                />
              ) : null}
            </button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[11px] leading-4 text-muted">
              <ShieldCheck aria-hidden="true" size={13} />
              Estimation indicative · Le taximètre fait foi
            </p>
          </form>
        </section>
      </div>

      <div className="mx-auto mt-8 hidden max-w-[1440px] grid-cols-3 gap-4 px-8 pb-8 lg:grid">
        {[
          {
            icon: Calculator,
            title: 'Barème officiel',
            text: 'Le calcul applique le tarif de prise en charge et le prix au pas de distance configurés par l’API.',
          },
          {
            icon: MapPinned,
            title: 'Itinéraire routier',
            text: 'La distance et la durée proviennent du calcul d’itinéraire OpenRouteService.',
          },
          {
            icon: ShieldCheck,
            title: 'Estimation transparente',
            text: 'La fourchette affichée reste indicative : seul le montant du taximètre est exigible.',
          },
        ].map((feature) => {
          const Icon = feature.icon
          return (
            <div
              key={feature.title}
              className="rounded-2xl border border-hairline bg-white p-5 shadow-card"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-soft text-navy">
                <Icon aria-hidden="true" size={20} />
              </span>
              <h2 className="mt-3 font-display text-base font-bold text-ink">
                {feature.title}
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted">{feature.text}</p>
            </div>
          )
        })}
      </div>
    </div>
  )
}
