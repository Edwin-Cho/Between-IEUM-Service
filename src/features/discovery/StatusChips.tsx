import { STATUS_OPTIONS } from './format'
import { useSlidingIndicator } from './useSlidingIndicator'
import styles from './StatusChips.module.css'

const choices = STATUS_OPTIONS.filter(choice => choice.value !== 'CLOSED')

export function StatusChips({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>('button[aria-pressed="true"]', value)
  return <div className={styles.wrapper}>
    <span className={styles.label} aria-hidden="true">모집 상태</span>
    <div role="group" aria-label="모집 상태" className={styles.track} ref={containerRef}>
      <span ref={indicatorRef} className={styles.indicator} aria-hidden="true" />
      {choices.map((choice) => <button type="button" key={choice.value} aria-pressed={choice.value === value}
        onClick={() => { if (choice.value !== value) onChange(choice.value) }}>
        {choice.label}
      </button>)}
    </div>
  </div>
}
