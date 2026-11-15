---
name: Tunisian Urban Transit Design
colors:
  surface: '#f9f9ff'
  surface-dim: '#d3daea'
  surface-bright: '#f9f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f0f3ff'
  surface-container: '#e7eefe'
  surface-container-high: '#e2e8f8'
  surface-container-highest: '#dce2f3'
  on-surface: '#151c27'
  on-surface-variant: '#4f4632'
  inverse-surface: '#2a313d'
  inverse-on-surface: '#ebf1ff'
  outline: '#827660'
  outline-variant: '#d4c5ab'
  surface-tint: '#785900'
  primary: '#785900'
  on-primary: '#ffffff'
  primary-container: '#ffc107'
  on-primary-container: '#6d5100'
  inverse-primary: '#fabd00'
  secondary: '#565e77'
  on-secondary: '#ffffff'
  secondary-container: '#d7dffd'
  on-secondary-container: '#5a627b'
  tertiary: '#006c49'
  on-tertiary: '#ffffff'
  tertiary-container: '#54e3a7'
  on-tertiary-container: '#006242'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#ffdf9e'
  primary-fixed-dim: '#fabd00'
  on-primary-fixed: '#261a00'
  on-primary-fixed-variant: '#5b4300'
  secondary-fixed: '#dae2ff'
  secondary-fixed-dim: '#bec6e3'
  on-secondary-fixed: '#131b30'
  on-secondary-fixed-variant: '#3e465e'
  tertiary-fixed: '#6ffbbe'
  tertiary-fixed-dim: '#4edea3'
  on-tertiary-fixed: '#002113'
  on-tertiary-fixed-variant: '#005236'
  background: '#f9f9ff'
  on-background: '#151c27'
  surface-variant: '#dce2f3'
typography:
  display-price:
    fontFamily: Space Grotesk
    fontSize: 40px
    fontWeight: '700'
    lineHeight: 48px
    letterSpacing: -0.03em
  display-price-mobile:
    fontFamily: Space Grotesk
    fontSize: 34px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 22px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.01em
  headline-sm:
    fontFamily: Space Grotesk
    fontSize: 18px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: Inter
    fontSize: 16px
    fontWeight: '500'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 20px
  body-sm:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
  label-lg:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
    letterSpacing: 0.01em
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '600'
    lineHeight: 16px
    letterSpacing: 0.02em
  label-sm:
    fontFamily: Inter
    fontSize: 10px
    fontWeight: '700'
    lineHeight: 14px
    letterSpacing: 0.04em
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-mobile: 0.75rem
  margin: 1.25rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
---

## Brand & Style

The design system is engineered for immediate utility, clarity, and trust in urban mobility. Designed primarily for Tunisian urban commuters and visitors, the aesthetic balances modern utility with local authenticity—anchored by the iconic Mediterranean and Tunisian street-cab visual language.

The emotional core is reassurance and precision. Users calculating taxi fares seek fairness, transparency, and speed under time constraints and outdoor lighting conditions. The style merges **Clean Modern Utility** with **Tactile High-Contrast Elements**: warm sunny vibrancy counterbalanced by disciplined deep navy surfaces, tactile card elevations, and ultra-legible numerical figures that eradicate ambiguity when negotiating or preparing cab fare.

## Colors

The palette establishes an assertive functional hierarchy optimized for bright Mediterranean sunlight and quick glancing.

- **Primary (`#FFC107`)**: The vibrant Tunisian taxi yellow. Used purposefully for prime highlights, active trip states, brand identifiers, and key focal anchors. It must never host white text; pair exclusively with Deep Navy for contrast compliance.
- **Secondary / Brand Dark (`#1A2238`)**: Deep Navy slate. Serves as the high-contrast foundational anchor for dominant calls-to-action, major headers, numerical price totals, and active bottom navigation states.
- **Tertiary & Semantic Signals**:
  - Departure / Origin Accent: `#10B981` (Emerald Green) represents origin waypoints, clear traffic, and standard daytime fare status.
  - Destination Accent: `#EF4444` (Coral Red) indicates arrival pins, terminal targets, surcharge notices, and dense traffic delays.
  - Caution / Congestion Accent: `#F59E0B` (Amber) for moderate delay warnings and transitional luggage or night rate alerts.
- **Neutral Surface Ecosystem**:
  - Canvas Background: `#F7F8FA` creates an airy, low-glare foundation.
  - Surface Pure: `#FFFFFF` for cards, bottom sheets, and interactive inputs.
  - Hairline Boundaries: `#E5E7EB` for crisp separation without visual weight.
  - Subdued Text / Glyphs: `#6B7280` for secondary metadata and auxiliary unit labels (`DT / TND`).

## Typography

The typographic system leverages **Space Grotesk** for structured, confident headlines and high-visibility financial metrics, paired with **Inter** for clean readability across complex form configurations and multi-row breakdowns.

- **Numerics & Tarifs**: Numerical prices in Tunisian Dinars use `display-price` with tight tracking (`-0.03em`) and tabular numeric settings (`tnum`) to eliminate layout jump during live meter or route recalibrations. The currency descriptor (`DT` or `TND`) is styled in `label-md` or `headline-sm` positioned adjacent or slightly superscripted to prioritize the numerical total.
- **Readability Rules**: All route segments, micro-labels (such as meter drop charges, baggage fees, night increments), and helper notes use medium or semibold weights of `Inter` to prevent degradation under mobile glare.

## Layout & Spacing

The layout follows an agile, mobile-first single-column structure designed for one-handed operation during transit.

- **Grid & Margins**: A 4-column layout on standard viewport sizes (360px–430px) expanding into an aligned centered container maxed at 560px on tablet/desktop viewports. Screen margins stay locked at `1rem` (16px) on mobile to maximize card surface area while avoiding border fatigue.
- **Rhythm**: All interactive touch zones enforce a minimum tap target of 48px height. Stacking flows downward logically:
  1. Origin/Destination Waypoint Card
  2. Route Modifiers & Surcharge Switches (Horizontal Scroll/Grid)
  3. Fare Summary & Tariff Breakdown Module
  4. Floating Action / Sticky Primary Trigger
- **Z-Axis Hierarchy**: Sticky navigation and floating calculate triggers sit securely above scrolling content containers using rigid content bottom insets equal to the bottom navigation height + `1.5rem`.

## Elevation & Depth

Depth is established through soft, multi-layered ambient diffusion that mimics warm outdoor light, avoiding stark digital drop shadows.

- **Flat Surface (Level 0)**: Canvas background `#F7F8FA`. Inputs and toggle containers in inactive states utilize a 1px border of `#E5E7EB` with no shadow.
- **Standard Card (Level 1)**: Pure white `#FFFFFF` cards use an ambient shadow: `0 2px 8px -2px rgba(26, 34, 56, 0.04), 0 4px 16px -1px rgba(26, 34, 56, 0.06)`. This isolates route planning elements cleanly from the `#F7F8FA` background.
- **Active / Floating Overlays (Level 2)**: Bottom sheets, sticky breakdown summaries, and active navigation bars use: `0 8px 24px -4px rgba(26, 34, 56, 0.08), 0 2px 6px -1px rgba(26, 34, 56, 0.04)`.
- **Primary CTA Accent Glow**: Primary `#FFC107` and `#1A2238` action buttons emit a soft contextual contact shadow on tap: `0 6px 16px -2px rgba(26, 34, 56, 0.20)` for deep navy, and `0 6px 16px -2px rgba(255, 193, 7, 0.35)` for yellow highlights.

## Shapes

The design uses balanced, modern radii tailored to card modules, control groups, and pill-shaped action indicators.

- **Cards & Primary Bottom Sheets**: `1rem` (16px) corner radius. Yields a structured, approachable mobile containment shape.
- **Inputs & Interactive Fields**: `0.75rem` (12px) corner radius. Balances visual enclosure with internal vertical padding.
- **Badges, Chips & Small Controls**: `0.5rem` (8px) for concise traffic tags; fully rounded pill shapes (`9999px`) for contextual toggle buttons, status pills, and prominent CTAs.

## Components

### Buttons
- **Primary CTA**: Deep Navy background (`#1A2238`), crisp white text (`#FFFFFF`), `14px` / `16px` border-radius or full pill (`9999px`). 52px height for high-confidence triggering.
- **Accent CTA**: Taxi Yellow (`#FFC107`) background with Deep Navy (`#1A2238`) bold text, reserved for instant recalculation or "Estimer le Prix".
- **Ghost / Tertiary**: Transparent background, Deep Navy text, `1px` subtle outline (`#E5E7EB`), hover/active state `#F3F4F6`.

### Inputs (Origin & Destination)
- Double-stacked input card connected by a vertical route line:
  - Origin Input: Features a 10px circular Emerald Green (`#10B981`) node on the left flank.
  - Destination Input: Features a 10px circular Coral Red (`#EF4444`) square or pin node.
  - Connecting line: 2px dashed or solid `#E5E7EB`.
- Surface is `#FFFFFF`, text is `body-lg` Deep Navy, placeholder `#9CA3AF`.

### Route Modifiers & Surcharge Toggles (Options de Course)
- Segmented toggle chips for situational surcharges:
  - **Tarif Nuit (+50% / Majoration de nuit)**: Icon indicator (crescent moon). Active state switches to Deep Navy container with Taxi Yellow accent icon.
  - **Aéroport (+ Frais fixe d'accès)**: Airplane icon.
  - **Bagages Volumineux**: Luggage icon with counter badge (`+1`, `+2`).
- Each toggle operates with an active outline (`#FFC107` or `#1A2238`) and smooth background shift to indicate activation.

### Traffic State Badges (État de Trafic)
- Ultra-compact tags using `label-sm` with a live 6px pulsing dot:
  - **Fluide**: Pale emerald background (`#ECFDF5`), deep emerald text (`#065F46`), dot `#10B981`.
  - **Modéré**: Pale amber background (`#FFFBEB`), deep amber text (`#92400E`), dot `#F59E0B`.
  - **Dense**: Pale red background (`#FEF2F2`), deep red text (`#991B1B`), dot `#EF4444`.

### Price Breakdown Card (Fiche de Détail)
- **Primary Hero Amount**: Massive Space Grotesk display number with inline unit (`DT`).
- **Granular Itemization**: Divided by hairline rules (`#F3F4F6`):
  - Prise en charge initiale (Drop fare)
  - Tarif distance calculé (km parcourus)
  - Temps d'attente estimé / Ralentissements
  - Suppléments appliqués (Nuit / Bagages / Accès)
- Range indicator badge showing minimum and maximum anticipated meter spread (e.g., `8.200 - 9.500 DT`).

### Bottom Navigation Bar
- Fixed 3-tab layout positioned at the base:
  1. **Estimer** (Taxi meter / route pin icon)
  2. **Historique** (Receipt / clock icon)
  3. **Tarifs** (Official regulatory tariff scale table icon)
- Inactive items rendered in `#6B7280`; active item rendered in `#1A2238` with a Taxi Yellow (`#FFC107`) indicator micro-pill underneath.