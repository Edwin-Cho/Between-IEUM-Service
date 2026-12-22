import type { AnalyticsSummary } from '../../types/domain'
import { chatActivation, detailToJoinRate, formatRate, funnelSteps, hasSessionFunnel } from './metrics'
import styles from './KpiCards.module.css'

interface Kpi {
  label: string
  value: string
  /** 숫자 뒤 단위 (작은 흐린 글자) */
  unit?: string
  note?: string
}

const SHORT_DATA = '아직 데이터가 부족해요.'

export function KpiCards({ summary }: { summary: AnalyticsSummary }) {
  // 전환율은 고유 세션 기준 (이벤트 건수로 나누면 한 세션의 반복 이벤트 때문에 100% 를 넘을 수 있음)
  const sessionsReady = hasSessionFunnel(summary)
  const detailToJoin = detailToJoinRate(funnelSteps(summary))
  const chat = chatActivation(summary)

  const kpis: Kpi[] = [
    { label: '총 모임 수', value: summary.totalMeetings.toLocaleString('ko-KR'), unit: '개', note: '전체 기간' },
    {
      label: '활성 참여 신청',
      value: summary.activeJoinRequests.toLocaleString('ko-KR'),
      unit: '건',
      note: '승인 대기 + 확정',
    },
    {
      label: '상세→신청 전환율',
      value: sessionsReady ? formatRate(detailToJoin) : '집계 없음',
      note: !sessionsReady ? '세션 집계가 아직 없어요.' : detailToJoin === null ? SHORT_DATA : '고유 세션 기준',
    },
    {
      label: '매칭 채팅 활성률',
      value: formatRate(chat.rate),
      note: `확정 모임 ${chat.confirmed.toLocaleString('ko-KR')}개 중 ${chat.chatted.toLocaleString('ko-KR')}개 채팅`,
    },
  ]

  return (
    <ul className={styles.grid} aria-label="핵심 지표">
      {kpis.map((kpi) => (
        <li key={kpi.label} className={styles.card}>
          <p className={styles.label}>{kpi.label}</p>
          <p className={`${styles.value} tabularNums`}>
            {kpi.value}
            {kpi.unit && <small className={styles.unit}>{kpi.unit}</small>}
          </p>
          {kpi.note && <p className={styles.note}>{kpi.note}</p>}
        </li>
      ))}
    </ul>
  )
}
