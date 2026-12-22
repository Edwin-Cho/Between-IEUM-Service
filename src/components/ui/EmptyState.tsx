import type { ReactNode } from 'react'
import { BrandArtwork } from './Artwork'
import styles from './EmptyState.module.css'

export interface EmptyStateProps {
  title: string
  /** 결과가 없는 이유 */
  description?: string
  /** 다음 행동 하나 (Button / ButtonLink) */
  action?: ReactNode
  /** 초기화 · 모임 만들기 같은 보조 행동 */
  secondaryAction?: ReactNode
  /** 장식 그림 대신 쓸 아이콘 — 없으면 빈 접시 마스코트(mascot-empty.jpg) */
  icon?: ReactNode
  headingLevel?: 2 | 3
}

/** 결과 없음 안내 — 페이지 오류와 구별해서 사용 */
export function EmptyState({ title, description, action, secondaryAction, icon, headingLevel = 2 }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  return (
    <div className={styles.empty}>
      <div className={styles.visual} aria-hidden="true">
        {icon ?? <BrandArtwork variant="empty" className={styles.mascot} />}
      </div>
      <Heading className={styles.title}>{title}</Heading>
      {description && <p className={styles.description}>{description}</p>}
      {(action || secondaryAction) && (
        <div className={styles.actions}>
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  )
}
