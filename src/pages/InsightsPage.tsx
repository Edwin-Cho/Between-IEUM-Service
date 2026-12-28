import { useEffect, useState } from 'react'
import { Badge, Button, Skeleton } from '../components/ui'
import { dataSourceMode, repositories } from '../services'
import type { AnalyticsSummary, Meeting } from '../types/domain'
import { FunnelChart } from '../features/analytics/FunnelChart'
import { FunnelTable } from '../features/analytics/FunnelTable'
import { KpiCards } from '../features/analytics/KpiCards'
import {
  detailToJoinRate,
  funnelSteps,
  hasSessionFunnel,
  regionCounts,
  weakestStep,
} from '../features/analytics/metrics'
import { OpenSeats } from '../features/analytics/OpenSeats'
import { PopularStats } from '../features/analytics/PopularStats'
import { ValidationMetrics } from '../features/analytics/ValidationMetrics'
import styles from '../features/analytics/InsightsPage.module.css'
import { DemoBatchButton } from '../features/analytics/demo/DemoBatchButton' // DEMO-DUMMY
import { DemoInsightsGrid } from '../features/analytics/demo/DemoInsightsGrid' // DEMO-DUMMY
import { useDemoOps, type DemoOps } from '../features/analytics/demo/useDemoOps' // DEMO-DUMMY

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; summary: AnalyticsSummary; meetings: Meeting[]; loadedAt: number }

const fullDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'full' })

export default function InsightsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const demoOps = useDemoOps() // DEMO-DUMMY

  useEffect(() => {
    let active = true
    Promise.all([repositories.analytics.getSummary(), repositories.meetings.list()])
      .then(([summary, meetings]) => {
        if (active) setState({ status: 'ready', summary, meetings, loadedAt: Date.now() })
      })
      .catch((error: unknown) => {
        if (active) {
          setState({
            status: 'error',
            message: error instanceof Error && error.message ? error.message : '인사이트를 불러오지 못했어요.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [attempt])

  const retry = () => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  const isSupabase = dataSourceMode === 'supabase'
  const isLive = isSupabase && state.status === 'ready'
  const liveFailed = isSupabase && state.status === 'error'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titles}>
          <h1 className={styles.title}>운영 인사이트</h1>
          {state.status === 'ready' && (
            <p className={styles.date}>
              <time dateTime={new Date(state.loadedAt).toISOString()}>{fullDate.format(state.loadedAt)}</time> 기준
            </p>
          )}
        </div>
        <div className={styles.badges}>
          {/* DEMO-DUMMY */ demoOps && state.status === 'ready' && <DemoBatchButton ops={demoOps} />}
          {isLive && <Badge variant="live">실시간</Badge>}
          {liveFailed && <Badge variant="closed">실시간 오류</Badge>}
          {liveFailed && <p className={styles.liveFailed}>실시간 조회 실패 · 잠시 후 다시 시도해 주세요</p>}
        </div>
      </header>

      {(isLive || !isSupabase) && (
        <p className={styles.banner}>
          {isLive ? (
            <>
              <strong>실시간 집계</strong> · Supabase 익명 집계 결과예요.
            </>
          ) : (
            <>
              <strong>샘플 데이터</strong> · 실제 이용 기록이 아니라 브라우저에 저장된 데모 데이터를 집계했어요.
            </>
          )}{' '}
          <span className={styles.period}>집계 기준: 전체 기간</span>
        </p>
      )}

      {state.status === 'loading' && (
        <div className={styles.loading} aria-busy="true">
          <span className="visually-hidden">인사이트를 불러오는 중</span>
          <div className={styles.kpiSkeletons}>
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} shape="rect" height={76} />
            ))}
          </div>
          <div className={styles.charts}>
            <Skeleton shape="rect" height={360} />
            <Skeleton shape="rect" height={360} />
          </div>
        </div>
      )}

      {state.status === 'error' && (
        <div className={styles.error} role="alert">
          <p>{state.message}</p>
          <Button variant="secondary" onClick={retry}>
            다시 시도
          </Button>
        </div>
      )}

      {state.status === 'ready' && (
        <InsightsContent
          summary={state.summary}
          meetings={state.meetings}
          loadedAt={state.loadedAt}
          demoOps={demoOps} // DEMO-DUMMY
        />
      )}
    </div>
  )
}

function InsightsContent({
  summary,
  meetings,
  loadedAt,
  demoOps, // DEMO-DUMMY
}: {
  summary: AnalyticsSummary
  meetings: Meeting[]
  loadedAt: number
  demoOps: DemoOps | null // DEMO-DUMMY
}) {
  const steps = funnelSteps(summary)
  const sessionsReady = hasSessionFunnel(summary)
  const noEvents = Object.values(summary.eventCounts).every((count) => count === 0)

  const funnel = (
    <FunnelChart
      steps={steps}
      empty={noEvents}
      sessionsReady={sessionsReady}
      detailToJoinRate={detailToJoinRate(steps)}
      weakest={noEvents ? null : weakestStep(steps)}
    />
  )
  const popular = <PopularStats categoryStats={summary.categoryStats} regions={regionCounts(meetings, 5)} />
  const funnelTable = <FunnelTable steps={steps} />
  const openSeats = <OpenSeats meetings={meetings} now={loadedAt} />
  const grids = (
    <>
      <div className={styles.charts}>
        {funnel}
        {popular}
      </div>
      <div className={styles.tables}>
        {funnelTable}
        {openSeats}
      </div>
    </>
  )

  return (
    <>
      <KpiCards summary={summary} />
      {/* DEMO-DUMMY: 지울 때 {grids} 만 남김 */ demoOps ? (
        <DemoInsightsGrid ops={demoOps} popular={popular} openSeats={openSeats} funnel={funnel} funnelTable={funnelTable} />
      ) : (
        grids
      )}
      <ValidationMetrics summary={summary} />
    </>
  )
}
