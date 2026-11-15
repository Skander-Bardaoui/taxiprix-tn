import {
  CheckCircle2,
  MapPin,
  MapPinned,
  SearchX,
} from 'lucide-react'
import { useRef, useState } from 'react'
import type { FocusEvent, KeyboardEvent } from 'react'

import { useGeocodeSearch } from '../hooks/useGeocodeSearch'
import type { GeocodeResult, SelectedPlace } from '../types/api'
import { Spinner } from './Spinner'

type WaypointTone = 'origin' | 'destination'

interface PlaceAutocompleteProps {
  id: string
  label: string
  tone: WaypointTone
  value: string
  selectedPlace: SelectedPlace | null
  placeholder: string
  onChange: (value: string) => void
  onSelect: (place: GeocodeResult) => void
  isLocating?: boolean
  isPickingOnMap?: boolean
}

export function PlaceAutocomplete({
  id,
  label,
  tone,
  value,
  selectedPlace,
  placeholder,
  onChange,
  onSelect,
  isLocating = false,
  isPickingOnMap = false,
}: PlaceAutocompleteProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const isTouchingListRef = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const { results, isSearching, hasSearched, error } = useGeocodeSearch(
    value,
    selectedPlace === null,
  )

  const listboxId = `${id}-suggestions`
  const showDropdown =
    isOpen &&
    selectedPlace === null &&
    value.trim().length >= 2 &&
    (isSearching || hasSearched || error !== null)

  const selectPlace = (place: GeocodeResult) => {
    isTouchingListRef.current = false
    onSelect(place)
    setIsOpen(false)
    setActiveIndex(-1)
    inputRef.current?.blur()
  }

  const handleInputChange = (nextValue: string) => {
    onChange(nextValue)
    setIsOpen(true)
    setActiveIndex(-1)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown) {
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      if (results.length > 0) {
        setActiveIndex((currentIndex) =>
          Math.min(currentIndex + 1, results.length - 1),
        )
      }
      return
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((currentIndex) =>
        currentIndex <= 0 ? results.length - 1 : currentIndex - 1,
      )
      return
    }

    if (event.key === 'Escape') {
      setIsOpen(false)
      setActiveIndex(-1)
      return
    }

    if (event.key === 'Enter' && results.length > 0) {
      event.preventDefault()
      const place =
        results[activeIndex >= 0 ? activeIndex : 0] ?? results[0] ?? null
      if (place) {
        selectPlace(place)
      }
    }
  }

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (isTouchingListRef.current) {
      window.setTimeout(() => {
        isTouchingListRef.current = false
        setIsOpen(false)
        setActiveIndex(-1)
      }, 250)
      return
    }

    if (!event.currentTarget.contains(event.relatedTarget)) {
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }

  const activeOptionId =
    activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined

  return (
    <div className="relative" onBlur={handleBlur}>
      <div
        className={`flex min-h-[54px] items-center gap-3 rounded-xl bg-white px-3 shadow-[0_1px_3px_rgba(26,34,56,0.05)] transition-shadow focus-within:ring-2 focus-within:ring-navy ${
          isPickingOnMap ? 'ring-2 ring-navy' : 'ring-1 ring-transparent'
        }`}
      >
        <span
          aria-hidden="true"
          className={`h-3.5 w-3.5 shrink-0 rounded-full ring-2 ring-white ${
            tone === 'origin'
              ? 'bg-origin shadow-[0_0_0_1px_rgba(16,185,129,0.2)]'
              : 'bg-destination shadow-[0_0_0_1px_rgba(239,68,68,0.2)]'
          }`}
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <label
              htmlFor={id}
              className="text-[10px] font-bold tracking-[0.08em] text-muted uppercase"
            >
              {label}
            </label>
            {isPickingOnMap ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#8a6500]">
                <MapPinned aria-hidden="true" size={11} />
                Sur la carte
              </span>
            ) : isLocating ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted">
                <Spinner size={11} />
                Localisation…
              </span>
            ) : selectedPlace ? (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700">
                <CheckCircle2 aria-hidden="true" size={11} />
                Sélectionnée
              </span>
            ) : null}
          </div>
          <input
            ref={inputRef}
            id={id}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-haspopup="listbox"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-label={`${label} de la course`}
            autoComplete="off"
            spellCheck={false}
            value={value}
            placeholder={placeholder}
            onChange={(event) => handleInputChange(event.target.value)}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
            className="h-7 w-full min-w-0 truncate bg-transparent text-base font-medium text-ink outline-none placeholder:font-normal placeholder:text-[#9ca3af]"
          />
        </div>

      </div>

      {showDropdown ? (
        <div
          className="absolute inset-x-0 top-[calc(100%+0.375rem)] z-40 overflow-hidden rounded-xl border border-hairline bg-white shadow-float"
          onPointerDown={() => {
            isTouchingListRef.current = true
          }}
          onMouseDown={(event) => event.preventDefault()}
        >
          {isSearching ? (
            <p className="flex items-center gap-2 px-3.5 py-3 text-sm text-muted">
              <Spinner size={15} />
              Recherche d&apos;adresses…
            </p>
          ) : null}

          {!isSearching && error ? (
            <p role="alert" className="px-3.5 py-3 text-sm text-red-700">
              {error}
            </p>
          ) : null}

          {!isSearching && !error && results.length > 0 ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label={`Suggestions d'adresses pour ${label.toLowerCase()}`}
              className="max-h-64 overflow-y-auto py-1"
            >
              {results.map((place, index) => (
                <li key={`${place.lat}-${place.lon}-${place.label}`}>
                  <button
                    type="button"
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-selected={activeIndex === index}
                    title={place.label}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectPlace(place)}
                    className={`flex min-h-11 w-full items-start gap-2.5 px-3.5 py-3 text-left transition-colors focus-visible:bg-soft focus-visible:outline-none ${
                      activeIndex === index ? 'bg-soft' : 'hover:bg-canvas'
                    }`}
                  >
                    <MapPin
                      aria-hidden="true"
                      size={16}
                      className="mt-0.5 shrink-0 text-navy"
                    />
                    <span className="line-clamp-2 text-sm leading-5 text-ink">
                      {place.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {!isSearching && !error && hasSearched && results.length === 0 ? (
            <p className="flex items-center gap-2 px-3.5 py-3 text-sm text-muted">
              <SearchX aria-hidden="true" size={16} />
              Aucune adresse trouvée en Tunisie.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
