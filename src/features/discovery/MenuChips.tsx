import { useSyncExternalStore } from 'react'
import { Chip, FilterSelect } from '../../components/ui'
import { MENU_CATEGORIES, type MenuCategory } from '../../types/domain'
import { useSlidingIndicator } from './useSlidingIndicator'
import styles from './MenuChips.module.css'

type Choice = MenuCategory | ''
const options: { value: Choice; label: string }[] = [
  { value: '', label: '전체' },
  ...MENU_CATEGORIES.map(value => ({ value, label: value })),
]

function subscribe(onChange: () => void) {
  const breakpoints = ['(min-width: 375px)', '(min-width: 768px)'].map(query => window.matchMedia(query))
  breakpoints.forEach(media => media.addEventListener('change', onChange))
  return () => breakpoints.forEach(media => media.removeEventListener('change', onChange))
}
function shortcutCount() {
  return window.matchMedia('(min-width: 768px)').matches ? options.length
    : window.matchMedia('(min-width: 375px)').matches ? 3 : 2
}

export interface MenuChipsProps {
  value: string
  onChange: (value: Choice) => void
  variant?: 'home' | 'restaurant'
}

/** The compact and full layouts use the same catalog and the same filter action. */
export function MenuChips({ value, onChange, variant = 'home' }: MenuChipsProps) {
  const count = useSyncExternalStore(subscribe, shortcutCount, () => options.length)
  const compact = count < options.length
  const selected = options.find(option => option.value === value) ?? options[0]
  const shortcuts = options.slice(0, count)
  const inOverflow = compact && !shortcuts.some(option => option.value === selected.value)
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>(
    ':scope > button[aria-pressed="true"], :scope > [data-overflow-active="true"]', count + ':' + selected.value,
  )
  return (
    <div ref={containerRef} role="group" aria-label={variant === 'home' ? '메뉴 빠르게 고르기' : '메뉴 카테고리 필터'}
      className={styles.chips} data-compact={compact}>
      <span ref={indicatorRef} className={styles.indicator} aria-hidden="true"
        data-testid={variant === 'home' ? 'menu-selection-indicator' : undefined}
        data-filter-marker={variant === 'restaurant' ? '' : undefined} />
      {!compact && variant === 'restaurant' && <span className={styles.groupLabel}>메뉴</span>}
      {shortcuts.map(option => (
        <Chip key={option.value} size={variant === 'restaurant' && !compact ? 'sm' : 'md'}
          className={styles.chip} pressed={selected.value === option.value}
          onPressedChange={next => onChange(next ? option.value : '')}>{option.label}</Chip>
      ))}
      {compact && <div className={styles.more} data-overflow-active={inOverflow}>
        <FilterSelect label="전체 메뉴" value={selected.value} options={options}
          triggerLabel={inOverflow ? selected.label : '전체 메뉴'}
          onValueChange={next => { const choice = options.find(option => option.value === next); if (choice) onChange(choice.value) }} />
      </div>}
    </div>
  )
}
