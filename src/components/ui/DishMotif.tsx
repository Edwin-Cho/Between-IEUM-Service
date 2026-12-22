import type { CSSProperties } from 'react'
import styles from './DishMotif.module.css'

export type DishFood = 'grill' | 'herb' | 'stew'

export interface DishMotifProps {
  /** 접시 지름(px) */
  size?: number
  /** 접시 위 음식 색 조합 — grill(고기), herb(채소), stew(전골) */
  food?: DishFood
  /**
   * true: 접시 두 개 + 코랄 연결선 (히어로 배경용, 부모 영역을 채움)
   * false: 접시 하나 (카드 상단·빈 상태용)
   */
  pair?: boolean
  className?: string
}

/** 크림 접시 + 코랄 연결선 브랜드 모티프 — 순수 CSS, 장식이므로 항상 aria-hidden */
export function DishMotif({ size = 120, food = 'grill', pair = false, className }: DishMotifProps) {
  const vars = { '--dish-size': `${size}px` } as CSSProperties

  if (!pair) {
    return (
      <span aria-hidden="true" className={[styles.dish, styles[food], className ?? ''].filter(Boolean).join(' ')} style={vars}>
        <span className={styles.food} />
      </span>
    )
  }

  return (
    <span aria-hidden="true" className={[styles.scene, className ?? ''].filter(Boolean).join(' ')} style={vars}>
      <span className={styles.thread} />
      <span className={`${styles.dish} ${styles.grill} ${styles.first}`}>
        <span className={styles.food} />
      </span>
      <span className={`${styles.dish} ${styles.herb} ${styles.second}`}>
        <span className={styles.food} />
      </span>
    </span>
  )
}
