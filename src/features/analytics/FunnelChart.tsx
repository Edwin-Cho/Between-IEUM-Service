import { useId, type CSSProperties } from 'react'
import type { AnalyticsEventName } from '../../types/domain'
import { formatRate, type FunnelStep } from './metrics'
import styles from './FunnelChart.module.css'

/**
 * 전환 퍼널 — 세로 막대. 막대·눈금은 장식(aria-hidden), 단계 이름·값·전환율은 모두 글자로 제공
 * 강조색 막대는 하나: 직전 대비 전환율이 가장 낮은 단계 (아래 설명 문장으로도 알림), 나머지는 옅은 색
 */
interface FunnelChartProps {
  steps: FunnelStep[]
  empty: boolean
  /** 고유 세션 집계가 있는지 — 없으면(예전 RPC) 이벤트 건수만 보여 주고 전환율은 계산하지 않음 */
  sessionsReady: boolean
  detailToJoinRate: number | null
  weakest: { from: string; to: string; event: AnalyticsEventName; rate: number } | null
}

const count = (value: number) => value.toLocaleString('ko-KR')

/** 눈금 간격 — 1·2·2.5·5 × 10ⁿ 중 x 이상인 가장 작은 값 (최소 1) */
function niceStep(x: number): number {
  if (x <= 1) return 1
  const pow = 10 ** Math.floor(Math.log10(x))
  const factor = [1, 2, 2.5, 5, 10].find((f) => f * pow >= x) ?? 10
  return factor * pow
}

const TICKS = 4

export function FunnelChart({ steps, empty, sessionsReady, detailToJoinRate, weakest }: FunnelChartProps) {
  const headingId = useId()
  // 세션 집계가 있으면 세션 수, 없으면 이벤트 건수로 막대 높이를 잡음
  const values = steps.map((step) => (sessionsReady ? (step.sessions ?? 0) : step.count))
  const max = Math.max(0, ...values)
  const step = niceStep(max / TICKS)
  // 눈금 칸 수 (1~4) — 맨 위 눈금이 최댓값 바로 위가 되도록
  const intervals = Math.max(1, Math.ceil(max / step))
  const top = step * intervals
  const ticks = Array.from({ length: intervals + 1 }, (_, i) => top - i * step)
  const unit = sessionsReady ? '세션' : '건'

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          전환 퍼널
        </h2>
        <span className={styles.unitNote}>단위 {sessionsReady ? '고유 세션' : '이벤트 건수'}</span>
      </div>
      <p className={styles.caption}>
        {sessionsReady
          ? '방문부터 채팅까지 단계별 고유 세션 수예요. 직전 대비 전환율과 이벤트 건수는 아래 표에 있어요.'
          : '세션 집계가 없어 이벤트 건수만 보여 줘요. 전환율은 계산하지 않았어요.'}
      </p>
      {empty ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>아직 수집된 이벤트가 없어요</p>
          <p className={styles.emptyText}>모임을 둘러보고 신청하면 이곳에 이용 흐름이 쌓여요.</p>
        </div>
      ) : (
        <div className={styles.chart}>
          <ol className={styles.axis} aria-hidden="true">
            {ticks.map((tick, i) => (
              <li key={tick} style={{ top: `${(i / intervals) * 100}%` }}>
                {count(tick)}
              </li>
            ))}
          </ol>
          <ol className={styles.plot} style={{ '--n': intervals } as CSSProperties}>
            {steps.map((item, index) => {
              const highlighted = weakest?.event === item.event
              const value = values[index]
              const height = top > 0 ? (value / top) * 100 : 0
              return (
                <li
                  key={item.event}
                  className={highlighted ? `${styles.col} ${styles.peak}` : styles.col}
                  style={{ '--h': `${height}%` } as CSSProperties}
                >
                  <span className={styles.label}>{item.label}</span>
                  <span className={styles.value}>
                    {count(value)}
                    <span className="visually-hidden">
                      {unit}
                      {sessionsReady && index > 0 && `, 직전 대비 ${formatRate(item.rateFromPrevious)}`}
                      {highlighted && ', 강조: 전환율이 가장 낮은 단계'}
                    </span>
                  </span>
                  <span className={styles.bar} aria-hidden="true" />
                </li>
              )
            })}
          </ol>
        </div>
      )}
      {!empty && (
        <div className={styles.insight}>
          {sessionsReady ? (
            <p>
              {detailToJoinRate === null
                ? '상세에서 신청으로 넘어가는 비율을 계산하기엔 아직 데이터가 부족해요.'
                : `상세를 본 세션 중 ${formatRate(detailToJoinRate)}가 신청까지 이어졌어요.`}
            </p>
          ) : (
            <p>세션 집계가 없어 단계별 전환율은 집계 없음으로 둘게요.</p>
          )}
          {weakest && (
            <p className={styles.weakest}>
              <span className={styles.legend} aria-hidden="true" />
              강조 막대는 {weakest.to} 단계예요. {weakest.from} → {weakest.to} 전환율이 {formatRate(weakest.rate)}로
              가장 낮아, 이탈이 가장 많은 단계라 표시했어요.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
