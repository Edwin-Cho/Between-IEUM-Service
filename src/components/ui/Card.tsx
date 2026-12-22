import type { HTMLAttributes } from 'react'
import styles from './Card.module.css'

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** 시맨틱 요소 — 목록 안의 카드는 'li' 또는 'article' */
  as?: 'div' | 'article' | 'section' | 'li'
  /** 내부 여백 (none: 상단 이미지 영역이 있는 카드) */
  padding?: 'none' | 'md' | 'lg'
  /** raised: 흰 카드 + 헤어라인 + 그림자(기본) / inset: 카드 안쪽 낮은 면 / plain: 구분 없음 */
  tone?: 'raised' | 'inset' | 'plain'
}

/**
 * Warm White 표면 + 헤어라인 + 작은 중립 그림자 + 16px 반경(--radius-card).
 * 상세 이동은 제목 안의 단일 링크로 만들고, 카드 전체를 링크로 감싸거나 링크 안에 버튼을 넣지 마세요.
 */
export function Card({ as: Tag = 'div', padding = 'md', tone = 'raised', className, children, ...rest }: CardProps) {
  return (
    <Tag
      {...rest}
      className={[styles.card, tone === 'raised' ? '' : styles[tone], styles[padding], className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </Tag>
  )
}
