import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Check } from 'lucide-react'
import styles from './Chip.module.css'

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  /** 켜짐/꺼짐. 주지 않으면 누를 수 없는 정적 칩(span)으로 그립니다 */
  pressed?: boolean
  onPressedChange?: (next: boolean) => void
  /** sm 36px · md 44px (기본) */
  size?: 'sm' | 'md'
  children: ReactNode
}

/**
 * 토글 칩 — 미선택은 인셋 면(테두리 없음), 선택은 잉크 면 + 흰 글자 + 체크(색 외 단서).
 * 체크는 왼쪽 여백 안에 겹쳐 그려, 켜고 꺼도 칩 폭과 옆 칩 위치가 바뀌지 않습니다.
 * 메뉴 칩(B)·선호 메뉴(C)가 같은 모양을 쓰도록 공통으로 둡니다.
 */
export function Chip({ pressed, onPressedChange, size = 'md', className, children, onClick, ...rest }: ChipProps) {
  const classes = [styles.chip, styles[size], pressed ? styles.pressed : '', className ?? ''].filter(Boolean).join(' ')

  if (pressed === undefined) {
    return <span className={`${classes} ${styles.static}`}>{children}</span>
  }

  return (
    <button
      {...rest}
      type="button"
      aria-pressed={pressed}
      className={classes}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented) onPressedChange?.(!pressed)
      }}
    >
      {pressed && <Check size={12} strokeWidth={2.75} aria-hidden="true" className={styles.check} />}
      <span>{children}</span>
    </button>
  )
}
