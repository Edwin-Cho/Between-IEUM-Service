import { useLayoutEffect, useRef, type FocusEvent } from 'react'
import { Chip } from '../../components/ui'
import { MENU_CATEGORIES } from '../../types/domain'
import styles from './MenuChips.module.css'
import { useSlidingIndicator } from './useSlidingIndicator'

export interface MenuChipsProps {
  /** 현재 menu URL 값 ('' = 전체) */
  value: string
  onChange: (value: string) => void
}

const CHIPS = [{ value: '', label: '전체' }, ...MENU_CATEGORIES.map((c) => ({ value: c, label: c }))]

/**
 * 브라우저는 일부만 보이는 요소를 포커스해도 가로로는 스크롤하지 않아 칩 라벨과 포커스 링이 잘립니다.
 * 키보드 포커스일 때만 보정합니다 — 포인터로 누르는 도중에 칩이 움직이면 클릭이 옆 칩으로 빗나갑니다.
 */
function revealOnKeyboardFocus(event: FocusEvent<HTMLButtonElement>) {
  const chip = event.currentTarget
  if (chip.matches(':focus-visible')) chip.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

/** 퀵 메뉴 칩 — FilterBar 의 메뉴 선택과 같은 menu URL 상태를 읽고 씀 */
export function MenuChips({ value, onChange }: MenuChipsProps) {
  const current = CHIPS.some((c) => c.value === value) ? value : ''
  const scrollerRef = useRef<HTMLDivElement>(null)
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>('button[aria-pressed="true"]', current)
  useLayoutEffect(() => {
    const scroller = scrollerRef.current
    const active = containerRef.current?.querySelector<HTMLElement>('button[aria-pressed="true"]')
    if (!scroller || !active) return
    const region = scroller.getBoundingClientRect()
    const selected = active.getBoundingClientRect()
    const left = region.left + 12
    const right = region.right - 12
    const delta = selected.left < left ? selected.left - left : selected.right > right ? selected.right - right : 0
    if (delta) scroller.scrollBy({
      left: delta,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }, [current, containerRef])
  return (
    <div className={styles.scroller} ref={scrollerRef}>
      <div ref={containerRef} role="group" aria-label="메뉴 빠르게 고르기" className={styles.chips}>
        <span ref={indicatorRef} className={styles.indicator} aria-hidden="true" data-testid="menu-selection-indicator" />
        {CHIPS.map((chip) => (
          <Chip
            key={chip.label}
            className={styles.chip}
            onFocus={revealOnKeyboardFocus}
            pressed={chip.value === current}
            // 선택된 메뉴를 다시 누르면 전체로
            onPressedChange={(next) => onChange(next ? chip.value : '')}
          >
            {chip.label}
          </Chip>
        ))}
      </div>
    </div>
  )
}
