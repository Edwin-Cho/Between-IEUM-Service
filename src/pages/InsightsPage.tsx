import { useEffect, useRef, useState } from 'react'
import { Badge, Button, FilterSelect, Skeleton } from '../components/ui'
import { MeetingInsightExplorer } from '../features/analytics/MeetingInsightExplorer'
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
  | { status: 'ready'; summary: AnalyticsSummary; meetings: Meeting[]; loadedAt: number; attempt: number; refreshError?: string }

const updateDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Seoul',
})

export default function InsightsPage() {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [view, setView] = useState('all')
  const [attempt, setAttempt] = useState(0)
  const loadingRef = useRef(true)
  const demoOps = useDemoOps() // DEMO-DUMMY

  useEffect(() => {
    let active = true
    Promise.all([repositories.analytics.getSummary(), repositories.meetings.list()])
      .then(([summary, meetings]) => {
        if (active) {
          loadingRef.current = false
          setState({ status: 'ready', summary, meetings, loadedAt: Date.now(), attempt })
        }
      })
      .catch((error: unknown) => {
        if (active) {
          loadingRef.current = false
          const message = error instanceof Error && error.message ? error.message : '인사이트를 불러오지 못했어요.'
          setState((previous) => previous.status === 'ready'
            ? { ...previous, attempt, refreshError: message }
            : { status: 'error', message })

        }
      })
    return () => {
      active = false
    }
  }, [attempt])

  const refreshing = state.status === 'ready' && state.attempt !== attempt
  const retry = () => {
    if (loadingRef.current) return
    loadingRef.current = true
    if (state.status !== 'ready') setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  const isSupabase = dataSourceMode === 'supabase'
  const hasSummary = isSupabase && state.status === 'ready'
  const liveFailed = isSupabase && state.status === 'error'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titles}>
          <h1 className={styles.title}>운영 인사이트</h1>
          {state.status === 'ready' && (
            <p className={styles.date}>
              마지막 조회: <time dateTime={new Date(state.loadedAt).toISOString()}>{updateDate.format(state.loadedAt)}</time> (한국 시간)
            </p>
          )}
        </div>
        <div className={styles.badges}>
          {/* DEMO-DUMMY */ view === 'all' && demoOps && state.status === 'ready' && <DemoBatchButton ops={demoOps} />}
          {hasSummary && <Badge variant={refreshing || (state.status === 'ready' && state.refreshError) ? 'pending' : 'neutral'}>
            {refreshing ? '갱신 중' : state.status === 'ready' && state.refreshError ? '갱신 실패' : '최근 조회'}
          </Badge>}
          {liveFailed && <Badge variant="closed">조회 오류</Badge>}
          {liveFailed && <p className={styles.liveFailed}>집계 조회 실패 · 잠시 후 다시 시도해 주세요</p>}
          {state.status === 'ready' && (
            <Button variant="secondary" size="sm" loading={refreshing} loadingText="갱신 중…" onClick={retry}>집계 새로고침</Button>
          )}
        </div>
      </header>

      {(hasSummary || !isSupabase) && (
        <p className={styles.banner}>
          {hasSummary ? (
            <>
              <strong>최근 조회 집계</strong> · Supabase에서 조회한 집계 결과예요. 자동 갱신되지 않으며 새로고침으로 확인해 주세요.
            </>
          ) : (
            <>
              <strong>샘플 데이터</strong> · 실제 이용 기록이 아니라 브라우저에 저장된 데모 데이터를 집계했어요.
            </>
          )}{' '}
          <span className={styles.period}>전체 현황·전환 지표: 전체 기간</span>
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
        <>
          {refreshing && <p className={styles.refreshStatus} role="status">갱신 중 · 마지막 조회 결과를 표시해요.</p>}
          {!refreshing && state.refreshError && (
            <p className={styles.error} role="alert">새 집계를 조회하지 못했어요. 이전 조회 결과를 표시합니다. {state.refreshError}</p>
          )}
          <div aria-busy={refreshing || undefined} className={styles.refreshContent}>
            <InsightsContent
              view={view}
              onViewChange={setView}
              summary={state.summary}
              meetings={state.meetings}
              loadedAt={state.loadedAt}
              demoOps={demoOps} // DEMO-DUMMY
            />
          </div>
        </>
      )}
    </div>
  )
}

function InsightsContent({
  view,
  onViewChange,
  summary,
  meetings,
  loadedAt,
  demoOps, // DEMO-DUMMY
}: {
  view: string
  onViewChange: (value: string) => void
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
      <div className={styles.viewChooser}>
        <FilterSelect label="인사이트 보기" value={view} onValueChange={onViewChange} options={[
          { value: 'all', label: '전체 현황' }, { value: 'meetings', label: '모임 조건별 분석' }, { value: 'funnel', label: '전환 단계' },
        ]} />
        <p className={styles.scopeNote}>{view === 'meetings' ? '모임일·상태·메뉴·지역을 골라 모임 수와 남은 자리를 비교하세요.' : '전체 기간 집계예요. 모임일·지역별 현황은 ‘모임 조건별 분석’에서 볼 수 있어요.'}</p>
      </div>
      {view === 'meetings' ? <MeetingInsightExplorer meetings={meetings} now={loadedAt} />
        : view === 'funnel' ? <div className={styles.charts}>{funnel}{funnelTable}</div>
        : <>
          <KpiCards summary={summary} />
          {/* DEMO-DUMMY: 지울 때 {grids} 만 남김 */ demoOps ? (
            <DemoInsightsGrid ops={demoOps} popular={popular} openSeats={openSeats} funnel={funnel} funnelTable={funnelTable} />
          ) : grids}
          <ValidationMetrics summary={summary} />
        </>}
    </>
  )
}
