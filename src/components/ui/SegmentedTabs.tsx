import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import styles from './SegmentedTabs.module.css'
import { useSlidingIndicator } from '../../features/discovery/useSlidingIndicator'

export interface SegmentedTabItem<T extends string> {
  id: T
  label: string
  /** Explicit click/Enter/Space only; moving focus never runs this action. */
  onActivate?: () => void
  describedBy?: string
  disabled?: boolean
}

export interface SegmentedTabsProps<T extends string> {
  /** 탭 목록의 접근 가능한 이름 (예: "계정") */
  label: string
  items: SegmentedTabItem<T>[]
  value: T
  onChange: (next: T) => void
  /** 패널 내용. 모든 패널 껍데기는 유지되고 active=false 인 패널은 숨겨집니다 */
  renderPanel: (id: T, active: boolean) => ReactNode
  className?: string
}

/**
 * 세그먼트 탭 — role=tablist, 화살표·Home·End 로 이동(roving tabindex).
 * 활성 탭: 한 단계 밝은 흰 면 + 헤어라인 + 굵은 글자(색 외 단서).
 */
export function SegmentedTabs<T extends string>({
  label,
  items,
  value,
  onChange,
  renderPanel,
  className,
}: SegmentedTabsProps<T>) {
  const baseId = useId()
  const { containerRef, indicatorRef } = useSlidingIndicator<HTMLDivElement, HTMLSpanElement>('button[aria-selected="true"]', value)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const tabId = (i: number) => `${baseId}-tab-${i}`
  const panelId = (i: number) => `${baseId}-panel-${i}`

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabled = items.map((item, i) => item.disabled ? -1 : i).filter(i => i !== -1)
    const pos = enabled.indexOf(index)
    const count = enabled.length
    if (pos < 0) return
    const next =
      e.key === 'ArrowRight' ? enabled[(pos + 1) % count]
      : e.key === 'ArrowLeft' ? enabled[(pos + count - 1) % count]
      : e.key === 'Home' ? enabled[0]
      : e.key === 'End' ? enabled[count - 1]
      : null
    if (next === null) return
    e.preventDefault()
    onChange(items[next].id)
    tabRefs.current[next]?.focus()
  }

  return (
    <div className={className}>
      <div role="tablist" aria-label={label} className={styles.track} ref={containerRef}>
        <span ref={indicatorRef} className={styles.indicator} aria-hidden="true" data-segment-indicator="" />
        {items.map((item, i) => {
          const active = item.id === value
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[i] = el
              }}
              type="button"
              role="tab"
              id={tabId(i)}
              aria-selected={active}
              aria-controls={panelId(i)}
              aria-describedby={item.describedBy}
              disabled={item.disabled}
              tabIndex={active ? 0 : -1}
              className={active ? `${styles.tab} ${styles.active}` : styles.tab}
              onClick={() => { onChange(item.id); item.onActivate?.() }}
              onKeyDown={(e) => onKeyDown(e, i)}
            >
              {item.label}
            </button>
          )
        })}
      </div>
      {items.map((item, i) => {
        const active = item.id === value
        return (
          <div
            key={item.id}
            role="tabpanel"
            id={panelId(i)}
            aria-labelledby={tabId(i)}
            hidden={!active}
            className={styles.panel}
          >
            {renderPanel(item.id, active)}
          </div>
        )
      })}
    </div>
  )
}
