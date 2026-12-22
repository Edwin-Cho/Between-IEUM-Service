import type { ReactNode } from 'react'
import styles from './Badge.module.css'

export type BadgeVariant = 'open' | 'full' | 'closed' | 'pending' | 'confirmed' | 'live' | 'demo' | 'neutral'

export interface BadgeProps {
  variant?: BadgeVariant
  /** 상태를 글자로 함께 표시 (색만으로 구분하지 않기) */
  children: ReactNode
  className?: string
}

/** 상태 표시 배지 — 키보드 포커스를 받지 않는 정적 텍스트 */
export function Badge({ variant = 'neutral', children, className }: BadgeProps) {
  return <span className={[styles.badge, styles[variant], className ?? ''].filter(Boolean).join(' ')}>{children}</span>
}
