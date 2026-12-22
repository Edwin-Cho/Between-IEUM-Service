import type { ReactNode } from 'react'
import type { DemoOps } from './useDemoOps'
import { HourlyJoinsChart } from './HourlyJoinsChart'
import { OpsRecords } from './OpsRecords'
import styles from '../InsightsPage.module.css'

interface DemoInsightsGridProps {
  ops: DemoOps
  popular: ReactNode
  openSeats: ReactNode
  funnel: ReactNode
  funnelTable: ReactNode
}

/**
 * 예시 데이터를 켰을 때의 카드 배치 (시안 순서)
 * [시간대별 차트 | 메뉴·지역 인기] → [처리할 운영 기록 | 정원 남은 모임] → [전환 퍼널 | 단계별 집계]
 */
export function DemoInsightsGrid({ ops, popular, openSeats, funnel, funnelTable }: DemoInsightsGridProps) {
  return (
    <>
      <div className={styles.charts}>
        <HourlyJoinsChart />
        {popular}
      </div>
      <div className={styles.tables}>
        <OpsRecords records={ops.records} />
        {openSeats}
      </div>
      <div className={styles.charts}>
        {funnel}
        {funnelTable}
      </div>
    </>
  )
}
