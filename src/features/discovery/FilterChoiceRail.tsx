import type { ReactNode } from 'react'
import { useSlidingIndicator } from './useSlidingIndicator'
import styles from './FilterChoiceRail.module.css'
import menuStyles from './MenuChips.module.css'

/** The marker follows the real pressed button, including wrapped or horizontally scrolled rows. */
export function FilterChoiceRail({ label, value, className, children }: {
  label: string
  value: string
  className: string
  children: ReactNode
}) {
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>(
    ':scope > button[aria-pressed="true"]', value,
  )
  return (
    <div ref={containerRef} role="group" aria-label={label} onFocusCapture={(event) => {
      const chip = event.target
      if (chip instanceof HTMLButtonElement && chip.matches('[aria-pressed]:focus-visible')) {
        chip.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }
    }} className={`${styles.rail} ${className}`}>
      <span ref={indicatorRef} className={menuStyles.indicator} aria-hidden="true" data-filter-marker="" />
      {children}
    </div>
  )
}
