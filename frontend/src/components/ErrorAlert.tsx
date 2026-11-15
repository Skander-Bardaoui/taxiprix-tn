import { RotateCcw, TriangleAlert } from 'lucide-react'

interface ErrorAlertProps {
  message: string
  title?: string
  onRetry?: () => void
}

export function ErrorAlert({
  message,
  title = 'Une erreur est survenue',
  onRetry,
}: ErrorAlertProps) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-3.5 text-red-900"
    >
      <TriangleAlert
        aria-hidden="true"
        size={19}
        className="mt-0.5 shrink-0 text-destination"
      />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold">{title}</p>
        <p className="mt-0.5 text-sm leading-5 text-red-800">{message}</p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-red-900 shadow-sm ring-1 ring-red-200 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
          >
            <RotateCcw aria-hidden="true" size={13} />
            Réessayer
          </button>
        ) : null}
      </div>
    </div>
  )
}
