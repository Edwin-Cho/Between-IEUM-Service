import type { ReactNode } from 'react'
import { useSlidingIndicator } from './useSlidingIndicator'
import styles from './FilterChoiceRail.module.css'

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
    <div ref={containerRef} role="group" aria-label={label} className={`${styles.rail} ${className}`}>
      {children}
      <span ref={indicatorRef} className={styles.marker} aria-hidden="true" data-filter-marker="" />
    </div>
  )
}
