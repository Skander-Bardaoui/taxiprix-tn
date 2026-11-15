import { CarTaxiFront } from 'lucide-react'
import { Link } from 'react-router-dom'

interface LogoProps {
  subtitle?: string
  desktopSubtitle?: string
}

export function Logo({
  subtitle = 'Barème officiel',
  desktopSubtitle = 'Barème officiel',
}: LogoProps) {
  return (
    <Link
      to="/"
      className="flex min-h-11 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy focus-visible:ring-offset-2"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-taxi text-navy shadow-[0_3px_10px_-2px_rgba(255,193,7,0.55)]">
        <CarTaxiFront aria-hidden="true" size={23} strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-display text-[18px] leading-none font-bold tracking-tight text-ink">
          TaxiPrix <span className="text-navy">TN</span>
        </span>
        <span className="mt-1 text-[10px] leading-none font-semibold tracking-[0.14em] text-muted uppercase">
          <span className="lg:hidden">{subtitle}</span>
          <span className="hidden lg:inline">{desktopSubtitle}</span>
        </span>
      </span>
    </Link>
  )
}
