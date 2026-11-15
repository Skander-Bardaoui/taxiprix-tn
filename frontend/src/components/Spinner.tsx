import { LoaderCircle } from 'lucide-react'

interface SpinnerProps {
  size?: number
  className?: string
  label?: string
}

export function Spinner({
  size = 18,
  className = '',
  label,
}: SpinnerProps) {
  return (
    <span className={`inline-flex items-center justify-center ${className}`}>
      <LoaderCircle
        aria-hidden={label ? undefined : true}
        aria-label={label}
        role={label ? 'status' : undefined}
        size={size}
        className="animate-spin"
      />
      {label ? <span className="sr-only">{label}</span> : null}
    </span>
  )
}
