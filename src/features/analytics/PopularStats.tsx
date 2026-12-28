import { useId } from 'react'
import type { AnalyticsSummary } from '../../types/domain'
import styles from './PopularStats.module.css'

interface PopularStatsProps {
  categoryStats: AnalyticsSummary['categoryStats']
  regions: { region: string; count: number }[]
}

export function PopularStats({ categoryStats, regions }: PopularStatsProps) {
  const headingId = useId()
  const categories = [...categoryStats].sort((a, b) => b.meetingCount - a.meetingCount)
  const maxCategory = Math.max(1, ...categories.map((stat) => stat.meetingCount))
  const maxRegion = Math.max(1, ...regions.map((r) => r.count))

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId} className={styles.heading}>
        메뉴별 · 지역별 인기
      </h2>

      <h3 className={styles.subheading}>메뉴 — 모임 수 · 참여 신청</h3>
      {categories.length === 0 ? (
        <p className={styles.empty}>아직 등록된 모임이 없어요.</p>
      ) : (
        <ol className={styles.rows}>
          {categories.map((stat) => (
            <li key={stat.menuCategory} className={styles.row}>
              <span className={styles.name}>{stat.menuCategory}</span>
              <span className={styles.value}>
                {stat.meetingCount}개 <span className={styles.sub}>· 신청 {stat.joinCount}건</span>
              </span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.bar} style={{ width: `${(stat.meetingCount / maxCategory) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}

      <h3 className={styles.subheading}>지역 — 모임 수</h3>
      {regions.length === 0 ? (
        <p className={styles.empty}>아직 등록된 모임이 없어요.</p>
      ) : (
        <ol className={styles.rows}>
          {regions.map((r) => (
            <li key={r.region} className={styles.row}>
              <span className={styles.name}>{r.region}</span>
              <span className={styles.value}>{r.count}개</span>
              <span className={styles.track} aria-hidden="true">
                <span className={styles.bar} style={{ width: `${(r.count / maxRegion) * 100}%` }} />
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
