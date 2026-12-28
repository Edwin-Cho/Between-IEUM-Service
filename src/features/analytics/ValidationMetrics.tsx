import { useId } from 'react'
import type { AnalyticsSummary } from '../../types/domain'
import { formatRate, matchSuccess } from './metrics'
import styles from './ValidationMetrics.module.css'

/** 아직 수집하는 이벤트가 없어 숫자를 만들지 않는 지표 — "수집 예정"으로 둡니다 */
const PENDING_METRICS = [
  { label: '활동 완료율', definition: '확정된 모임이 실제 식사까지 이어진 비율' },
  { label: '재이용률', definition: '한 번 참여한 사용자가 다시 신청한 비율' },
]

const PENDING_NOTE = 'MVP 이후 후기·재참여 이벤트로 집계해요.'

/**
 * IEUM 3대 핵심 검증 지표 — 같은 폭 카드 3개 대신 한 판에
 * 수치가 있는 매칭 성사율 하나는 크게, 수집 예정인 두 지표는 조용한 목록으로 둡니다
 */
export function ValidationMetrics({ summary }: { summary: AnalyticsSummary }) {
  const headingId = useId()
  const match = matchSuccess(summary)

  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <h2 id={headingId} className={styles.heading}>
        IEUM 3대 핵심 검증 지표
      </h2>
      <div className={styles.panel}>
        <div className={styles.primary}>
          <p className={styles.label}>매칭 성사율</p>
          <p className={styles.value}>{formatRate(match.rate)}</p>
          <p className={styles.definition}>모임 중 확정 매칭이 1건 이상 생긴 비율</p>
          <p className={styles.note}>
            모임 {match.meetings.toLocaleString('ko-KR')}개 중 {match.matched.toLocaleString('ko-KR')}개 매칭
          </p>
        </div>
        <div className={styles.pending}>
          <ul className={styles.pendingList}>
            {PENDING_METRICS.map((metric) => (
              <li key={metric.label} className={styles.pendingItem}>
                <p className={styles.pendingRow}>
                  <span className={styles.pendingLabel}>{metric.label}</span>
                  <span className={styles.pendingValue}>수집 예정</span>
                </p>
                <p className={styles.definition}>{metric.definition}</p>
              </li>
            ))}
          </ul>
          <p className={styles.note}>{PENDING_NOTE}</p>
        </div>
      </div>
    </section>
  )
}
