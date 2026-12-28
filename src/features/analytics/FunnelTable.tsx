import { useId } from 'react'
import { formatRate, type FunnelStep } from './metrics'
import styles from './FunnelTable.module.css'

const count = (value: number) => value.toLocaleString('ko-KR')

/** 단계별 집계 표 — 세션 수 · 직전 대비 전환율(고유 세션 기준, ≤100%) · 이벤트 건수(참고용) */
export function FunnelTable({ steps }: { steps: FunnelStep[] }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId} className={styles.heading}>
        단계별 집계
      </h2>
      <div className={styles.scroll}>
        <table className={styles.table} aria-labelledby={headingId}>
          <thead>
            <tr>
              <th scope="col">단계</th>
              <th scope="col" className={styles.num}>
                세션
              </th>
              <th scope="col" className={styles.num}>
                직전 대비
              </th>
              <th scope="col" className={styles.num}>
                이벤트 건수
              </th>
            </tr>
          </thead>
          <tbody>
            {steps.map((step, index) => (
              <tr key={step.event}>
                <th scope="row" className={styles.stage}>
                  {step.label}
                </th>
                <td className={styles.num}>{step.sessions === null ? '—' : count(step.sessions)}</td>
                <td className={styles.num}>
                  {index === 0 ? '시작' : step.sessions === null ? '—' : formatRate(step.rateFromPrevious)}
                </td>
                <td className={styles.num}>{count(step.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>전환율은 두 단계를 모두 거친 고유 세션 기준이라 100%를 넘지 않아요.</p>
    </section>
  )
}
