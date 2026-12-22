import type { CSSProperties } from 'react'
import styles from './Skeleton.module.css'

export interface SkeletonProps {
  /** text: 한 줄 글자 / rect: 이미지·카드 영역 / circle: 아바타 */
  shape?: 'text' | 'rect' | 'circle'
  width?: CSSProperties['width']
  height?: CSSProperties['height']
  className?: string
}

/**
 * 로딩 자리 표시 — 장식이므로 aria-hidden.
 * 감싸는 로딩 영역에 aria-busy="true" 와 "불러오는 중" 텍스트(visually-hidden)를 함께 두세요.
 */
export function Skeleton({ shape = 'text', width, height, className }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={[styles.skeleton, styles[shape], className ?? ''].filter(Boolean).join(' ')}
      style={{ width, height }}
    />
  )
}
