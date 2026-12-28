import { useId, type CSSProperties } from 'react'
import { HOURLY_JOINS } from '.'
import { DemoTag } from './DemoTag'
import styles from './HourlyJoinsChart.module.css'

const TOP = 200
const TICKS = [200, 150, 100, 50, 0]

/**
 * 시간대별 참여 신청 (예시) — 세로 막대 12개, 가장 많은 시간만 액션색 + 값 글자
 * 막대·눈금은 장식, 각 시간의 값은 숨김 글로 모두 제공
 */
export function HourlyJoinsChart() {
  const headingId = useId()
  const peak = HOURLY_JOINS.reduce((best, item) => (item.count > best.count ? item : best))

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          시간대별 참여 신청
        </h2>
        <span className={styles.meta}>
          <span>단위 건</span>
          <DemoTag />
        </span>
      </div>
      <div className={styles.chart}>
        <ol className={styles.axis} aria-hidden="true">
          {TICKS.map((tick, i) => (
            <li key={tick} style={{ top: `${(i / (TICKS.length - 1)) * 100}%` }}>
              {tick}
            </li>
          ))}
        </ol>
        <ol className={styles.plot}>
          {HOURLY_JOINS.map((item) => {
            const isPeak = item === peak
            const hour = `${String(item.hour).padStart(2, '0')}시`
            return (
              <li
                key={item.hour}
                className={isPeak ? `${styles.col} ${styles.peak}` : styles.col}
                style={{ '--h': `${(item.count / TOP) * 100}%` } as CSSProperties}
              >
                <span className="visually-hidden">
                  {hour} {item.count}건{isPeak && ', 가장 많은 시간대'}
                </span>
                {isPeak && (
                  <span className={styles.value} aria-hidden="true">
                    {item.count}
                  </span>
                )}
                <span className={styles.bar} aria-hidden="true" />
                <span className={styles.label} aria-hidden="true">
                  {hour}
                </span>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
