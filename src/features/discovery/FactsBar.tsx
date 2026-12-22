import type { Meeting } from '../../types/domain'
import styles from './FactsBar.module.css'

const FALLBACK = { people: '모임별 안내', cost: '모임별 안내' }

/** 현재 신청 가능한 모임에서 인원 범위·최소 1인 비용 계산 */
function summarize(meetings: Meeting[] | null) {
  if (!meetings || meetings.length === 0) return FALLBACK
  const sizes = meetings.map((m) => m.maxParticipants)
  const min = Math.min(...sizes)
  const max = Math.max(...sizes)
  const costs = meetings.map((m) => m.estimatedCost).filter((c): c is number => typeof c === 'number')
  return {
    people: min === max ? `${min}명` : `${min}~${max}명`,
    cost: costs.length > 0 ? `1인 ${Math.min(...costs).toLocaleString('ko-KR')}원~` : '모임마다 달라요',
  }
}

/** 히어로 아래 4칸 요약 (B안 .facts) — 모집 중인 모임의 인원·비용 기준 */
export function FactsBar({ meetings }: { meetings: Meeting[] | null }) {
  const { people, cost } = summarize(meetings)
  const facts = [
    { label: '진행 방식', value: '1/N 한상' },
    { label: '인원', value: people },
    { label: '장소', value: '공개 식당' },
    { label: '모임 비용', value: cost },
  ]

  return (
    <dl className={styles.facts}>
      {facts.map((f) => (
        <div key={f.label} className={styles.fact}>
          <dt className={styles.label}>{f.label}</dt>
          <dd className={`${styles.value} tabularNums`}>{f.value}</dd>
        </div>
      ))}
    </dl>
  )
}
