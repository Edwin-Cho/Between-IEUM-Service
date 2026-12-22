import styles from './SeatDots.module.css'

/** 모임 정원 상한(meetingFormModel PARTICIPANTS_MAX = 10)보다 넉넉하게 — 넘으면 점을 그리지 않음 */
const MAX_SEATS = 12

export interface SeatDotsProps {
  /** 정원 (호스트 포함) */
  total: number
  /** 확정된 자리 수 (호스트 포함) */
  taken: number
  /** sm: 카드 · 목록, lg: 상세 참여 패널 */
  size?: 'sm' | 'lg'
  className?: string
}

/**
 * 좌석 점 — IEUM 시그니처. 확정된 자리는 코랄 점, 빈자리는 링, 확정된 자리끼리는 코랄 선으로 잇습니다.
 * 장식이 아니라 정원을 보여 주는 그림이므로 role="img" + 이름을 붙이고, 옆에 "2/4명" 글자를 함께 둡니다.
 */
export function SeatDots({ total, taken, size = 'sm', className }: SeatDotsProps) {
  if (!Number.isInteger(total) || total < 1 || total > MAX_SEATS) return null
  const filled = Math.max(0, Math.min(taken, total))

  return (
    <span
      className={[styles.dots, size === 'lg' ? styles.lg : '', className ?? ''].filter(Boolean).join(' ')}
      role="img"
      aria-label={`정원 ${total}명 중 ${filled}명 확정`}
    >
      {Array.from({ length: total }, (_, index) => (
        <span key={index} className={index < filled ? `${styles.seat} ${styles.taken}` : styles.seat} />
      ))}
    </span>
  )
}
