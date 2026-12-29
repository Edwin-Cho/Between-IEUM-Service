import { useMemo, useState } from 'react'
import { Button, FilterSelect } from '../../components/ui'
import type { Meeting } from '../../types/domain'
import { DEFAULT_MEETING_INSIGHT_FILTERS as DEFAULTS, insightRegion, meetingInsightSnapshot } from './meetingInsights'
import { OpenSeats } from './OpenSeats'
import styles from './InsightsPage.module.css'

const options = (values: string[]) => [...new Set(values)].sort((a,b) => a.localeCompare(b, 'ko')).map(value => ({ value, label: value }))
const periods = [
  {value: '', label: '전체 모임일'}, {value: 'today', label: '오늘'},
  {value: 'next7', label: '오늘부터 7일'}, {value: 'last7', label: '지난 7일 (오늘 포함)'},
]
const statuses = [
  { value: '', label: '전체 상태' }, { value: 'OPEN', label: '모집 중' },
  { value: 'FULL', label: '정원 마감' }, { value: 'CLOSED', label: '종료' },
]
export function MeetingInsightExplorer({ meetings, now }: {meetings: Meeting[]; now: number}) {
  const [filters, setFilters] = useState(DEFAULTS)
  const categoryOptions = useMemo(() => [{ value: '', label: '전체 메뉴' }, ...options(meetings.map(m => m.menuCategory))], [meetings])
  const regionOptions = useMemo(() => [{ value: '', label: '전체 지역' }, ...options(meetings.map(insightRegion))], [meetings])
  const cohort = useMemo(() => meetingInsightSnapshot(meetings, filters, now), [meetings, filters, now])
  const change = (key: keyof typeof filters) => (value: string) => setFilters(previous => ({...previous,[key]:value}))
  const active = Object.values(filters).some(Boolean)
  return (
    <section className={styles.explorer} aria-labelledby="meeting-insights-heading">
      <header>
        <h2 id="meeting-insights-heading">모임 조건별 분석</h2>
        <p className={styles.scopeNote}>이번에 조회한 모임 {meetings.length}개 안에서 비교해요. 모임일은 한국 시간 기준이며, 신청·방문·채팅 기록은 포함하지 않아요.</p>
      </header>
      <div className={styles.filterGrid}>
        <FilterSelect label="모임일" options={periods} value={filters.period} onValueChange={change('period')} />
        <FilterSelect label="모집 상태" options={statuses} value={filters.status} onValueChange={change('status')} />
        <FilterSelect label="메뉴 종류" options={categoryOptions} value={filters.category} onValueChange={change('category')} />
        <FilterSelect label="모임 지역" options={regionOptions} value={filters.region} onValueChange={change('region')} />
      </div>
      <div className={styles.resultBar}>
        <p role="status" aria-atomic="true">조건에 맞는 모임 <strong>{cohort.rows.length}개</strong></p>
        <Button variant="ghost" size="sm" disabled={!active} onClick={() => setFilters(DEFAULTS)}>조건 초기화</Button>
      </div>
      {cohort.rows.length ? <>
        <dl className={styles.subsetMetrics}>
          {([['모집 중',cohort.counts.OPEN,'개'],['정원 마감',cohort.counts.FULL,'개'],['종료',cohort.counts.CLOSED,'개'],['모집 중 남은 자리',cohort.seats,'석']] as const).map(([name,n,unit]) => (
            <div key={name}><dt>{name}</dt><dd>{n}{unit}</dd></div>
          ))}
        </dl>
        {cohort.openRows.length > 0 && <OpenSeats meetings={cohort.openRows} now={now} />}
      </> : <p className={styles.scopeNote}>이 조건에 해당하는 모임이 없어요. 날짜나 다른 조건을 바꿔 보세요.</p>}
    </section>
  )
}
