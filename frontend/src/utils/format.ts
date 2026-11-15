const threeDecimals = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
  useGrouping: false,
})

const oneDecimal = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  useGrouping: false,
})

const noDecimal = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 0,
  useGrouping: false,
})

const currency = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'TND',
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

const monthNames = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const

export function formatMillimes(millimes: number): string {
  if (!Number.isFinite(millimes)) {
    return '— DT'
  }
  return `${threeDecimals.format(millimes / 1000)} DT`
}

export function formatTnd(millimes: number): string {
  if (!Number.isFinite(millimes)) {
    return '— DT'
  }
  return currency.format(millimes / 1000)
}

export function formatPriceRangeValue(
  priceMinMillimes: number,
  priceMaxMillimes: number,
): string {
  if (!Number.isFinite(priceMinMillimes) || !Number.isFinite(priceMaxMillimes)) {
    return '— DT'
  }

  const min = oneDecimal.format(Math.round(priceMinMillimes / 100) / 10)
  const max = oneDecimal.format(Math.round(priceMaxMillimes / 100) / 10)
  return `${min} – ${max}`
}

export function formatPriceRange(
  priceMinMillimes: number,
  priceMaxMillimes: number,
): string {
  const value = formatPriceRangeValue(priceMinMillimes, priceMaxMillimes)
  return value === '— DT' ? value : `${value} DT`
}

export function formatDistance(km: number): string {
  if (!Number.isFinite(km)) {
    return '— km'
  }
  return `${oneDecimal.format(km)} km`
}

export function formatDistanceValue(km: number): string {
  if (!Number.isFinite(km)) {
    return '—'
  }
  return oneDecimal.format(km)
}

export function formatStepDistance(meters: number): string {
  if (!Number.isFinite(meters)) {
    return '—'
  }
  if (meters < 1000) {
    return `${noDecimal.format(meters)} m`
  }
  return `${oneDecimal.format(meters / 1000)} km`
}

export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) {
    return '— min'
  }

  const rounded = Math.round(minutes)
  if (rounded < 60) {
    return `${rounded} min`
  }

  const hours = Math.floor(rounded / 60)
  const remaining = rounded % 60
  return remaining === 0 ? `${hours} h` : `${hours} h ${remaining} min`
}

export function formatDurationValue(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes < 0) {
    return '—'
  }
  return noDecimal.format(Math.round(minutes))
}

export function formatMultiplier(multiplier: number): string {
  return `×${oneDecimal.format(multiplier)}`
}

export function formatTariffTime(value: string): string {
  const [hours = '', minutes = ''] = value.split(':')
  return hours && minutes ? `${hours}:${minutes}` : value
}

export function formatIsoDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
  if (!match) {
    return value
  }

  const year = match[1]
  const month = Number(match[2])
  const day = Number(match[3])
  const monthName = monthNames[month - 1]

  if (!year || !monthName || !Number.isFinite(day)) {
    return value
  }

  return `${day} ${monthName} ${year}`
}

export function formatDateTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}
