import L from 'leaflet'
import { Minus, Plus, Scan } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from 'react-leaflet'

import type { Coordinates } from '../types/api'

export type WaypointKind = 'origin' | 'destination'

const TUNIS_CENTER: [number, number] = [36.8065, 10.1815]

const originIcon = L.divIcon({
  className: '',
  html: '<div class="map-marker map-marker--origin"><span class="map-marker__dot"></span></div>',
  iconSize: [26, 26],
  iconAnchor: [13, 13],
})

const destinationIcon = L.divIcon({
  className: '',
  html: '<div class="map-marker map-marker--destination"><span class="map-marker__pin"></span></div>',
  iconSize: [30, 30],
  iconAnchor: [15, 15],
})

interface MapViewProps {
  origin?: Coordinates | null
  destination?: Coordinates | null
  route?: [number, number][]
  originLabel?: string
  destinationLabel?: string
  picking?: WaypointKind | null
  onMapPick?: (coordinates: Coordinates) => void
  onMarkerMove?: (kind: WaypointKind, coordinates: Coordinates) => void
}

interface MapClickHandlerProps {
  enabled: boolean
  onPick: (coordinates: Coordinates) => void
}

function MapClickHandler({ enabled, onPick }: MapClickHandlerProps) {
  useMapEvents({
    click(event) {
      if (!enabled) {
        return
      }
      onPick({ lat: event.latlng.lat, lon: event.latlng.lng })
    },
  })

  return null
}

function draggedCoordinates(event: L.LeafletEvent): Coordinates {
  const marker = event.target as L.Marker
  const position = marker.getLatLng()
  return { lat: position.lat, lon: position.lng }
}

interface MapBoundsProps {
  positions: [number, number][]
  hasRoute: boolean
}

function MapBounds({ positions, hasRoute }: MapBoundsProps) {
  const map = useMap()
  const signature = positions.map(([lat, lon]) => `${lat},${lon}`).join('|')

  useEffect(() => {
    if (positions.length === 0) {
      map.setView(TUNIS_CENTER, 12)
      return
    }

    if (positions.length === 1) {
      map.setView(positions[0] ?? TUNIS_CENTER, 14)
      return
    }

    map.fitBounds(L.latLngBounds(positions), {
      padding: hasRoute ? [46, 46] : [64, 64],
      maxZoom: 15,
    })
  }, [hasRoute, map, positions, signature])

  return null
}

interface MapControlsProps {
  positions: [number, number][]
  hasRoute: boolean
}

function MapControls({ positions, hasRoute }: MapControlsProps) {
  const map = useMap()

  const recenter = () => {
    if (positions.length === 0) {
      map.setView(TUNIS_CENTER, 12)
      return
    }
    if (positions.length === 1) {
      map.setView(positions[0] ?? TUNIS_CENTER, 14)
      return
    }
    map.fitBounds(L.latLngBounds(positions), {
      padding: hasRoute ? [46, 46] : [64, 64],
      maxZoom: 15,
    })
  }

  return (
    <div className="absolute top-4 right-4 z-[800] flex flex-col gap-2">
      <button
        type="button"
        onClick={recenter}
        aria-label="Recentrer la carte sur le trajet"
        className="grid h-11 w-11 place-items-center rounded-full bg-white/95 text-navy shadow-card backdrop-blur transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
      >
        <Scan aria-hidden="true" size={19} />
      </button>
      <div className="overflow-hidden rounded-full bg-white/95 shadow-card backdrop-blur">
        <button
          type="button"
          onClick={() => map.zoomIn()}
          aria-label="Zoomer sur la carte"
          className="grid h-11 w-11 place-items-center text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-inset"
        >
          <Plus aria-hidden="true" size={19} />
        </button>
        <div className="mx-auto h-px w-6 bg-hairline" aria-hidden="true" />
        <button
          type="button"
          onClick={() => map.zoomOut()}
          aria-label="Dézoomer sur la carte"
          className="grid h-11 w-11 place-items-center text-navy transition-colors hover:bg-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-inset"
        >
          <Minus aria-hidden="true" size={19} />
        </button>
      </div>
    </div>
  )
}

export function MapView({
  origin,
  destination,
  route,
  originLabel,
  destinationLabel,
  picking = null,
  onMapPick,
  onMarkerMove,
}: MapViewProps) {
  const positions = useMemo<[number, number][]>(() => {
    const nextPositions: [number, number][] = []

    if (origin) {
      nextPositions.push([origin.lat, origin.lon])
    }
    if (destination) {
      nextPositions.push([destination.lat, destination.lon])
    }

    return nextPositions
  }, [destination, origin])

  const routePositions = useMemo<[number, number][]>(() => {
    if (!route) {
      return []
    }
    return route.map(([lon, lat]) => [lat, lon])
  }, [route])

  const hasRoute = routePositions.length > 1
  const markersDraggable = onMarkerMove !== undefined

  const handleOriginDragEnd = (event: L.LeafletEvent) => {
    onMarkerMove?.('origin', draggedCoordinates(event))
  }

  const handleDestinationDragEnd = (event: L.LeafletEvent) => {
    onMarkerMove?.('destination', draggedCoordinates(event))
  }

  const regionLabel = picking
    ? `Carte du trajet en Tunisie. Cliquez pour choisir ${
        picking === 'origin' ? 'le point de départ' : 'la destination'
      }.`
    : 'Carte du trajet en Tunisie'

  return (
    <div
      role="region"
      aria-label={regionLabel}
      className="relative z-0 h-full w-full overflow-hidden"
    >
      <MapContainer
        center={TUNIS_CENTER}
        zoom={12}
        zoomControl={false}
        scrollWheelZoom
        className={`h-full w-full ${picking ? 'map-picking' : ''}`}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <MapClickHandler
          enabled={picking !== null && onMapPick !== undefined}
          onPick={(coordinates) => onMapPick?.(coordinates)}
        />

        {hasRoute ? (
          <>
            <Polyline
              positions={routePositions}
              pathOptions={{
                color: '#1A2238',
                weight: 8,
                opacity: 0.92,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
            <Polyline
              positions={routePositions}
              pathOptions={{
                color: '#FFC107',
                weight: 4,
                opacity: 1,
                lineCap: 'round',
                lineJoin: 'round',
              }}
            />
          </>
        ) : null}

        {origin ? (
          <Marker
            position={[origin.lat, origin.lon]}
            icon={originIcon}
            title={originLabel ?? 'Point de départ'}
            alt={originLabel ?? 'Point de départ'}
            draggable={markersDraggable}
            eventHandlers={{ dragend: handleOriginDragEnd }}
          >
            <Tooltip direction="top" offset={[0, -12]} opacity={1}>
              {originLabel ?? 'Départ'}
            </Tooltip>
          </Marker>
        ) : null}

        {destination ? (
          <Marker
            position={[destination.lat, destination.lon]}
            icon={destinationIcon}
            title={destinationLabel ?? 'Destination'}
            alt={destinationLabel ?? 'Destination'}
            draggable={markersDraggable}
            eventHandlers={{ dragend: handleDestinationDragEnd }}
          >
            <Tooltip direction="top" offset={[0, -14]} opacity={1}>
              {destinationLabel ?? 'Destination'}
            </Tooltip>
          </Marker>
        ) : null}

        <MapBounds positions={positions} hasRoute={hasRoute} />
        <MapControls positions={positions} hasRoute={hasRoute} />
      </MapContainer>
    </div>
  )
}

export default MapView
