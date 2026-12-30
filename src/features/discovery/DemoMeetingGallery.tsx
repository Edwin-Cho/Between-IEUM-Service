import { useMemo, useState } from 'react'
import { Badge, Button, Card, CategoryArtwork } from '../../components/ui'
import type { Meeting, MeetingFilter } from '../../types/domain'
import { createDemoMeetingCases, filterDemoMeetingCases } from '../../mocks/demoMeetingCases'
import { formatCost, formatMeetAt, regionOf } from './format'
import styles from './DemoMeetingGallery.module.css'

const PAGE_SIZE = 12

/** Purely illustrative cards, never a repository record, host profile, join target or analytics source. */
function DemoCard({ meeting }: { meeting: Meeting }) {
  return (
    <Card as="li" tone="plain" padding="none" className={styles.card}>
      {meeting.menuPhotoUrl ? <div className={styles.art}>
        <img src={meeting.menuPhotoUrl} alt="AI 메뉴 예시" width={640} height={480} loading="lazy" decoding="async" />
      </div> : <CategoryArtwork category={meeting.menuCategory} className={styles.art} />}
      <div className={styles.content}>
        <div className={styles.caption}><Badge variant="demo">예시</Badge><span>{meeting.menuCategory}</span></div>
        <h3>{meeting.title}</h3>
        <p className={styles.time}>{formatMeetAt(meeting.meetAt)}</p>
        <p>{regionOf(meeting.location)} · {formatCost(meeting.estimatedCost)}</p>
        <p className={styles.seats}>{meeting.confirmedCount + 1}/{meeting.maxParticipants}명 가상 확정 · {meeting.status === 'FULL' ? '가상 정원 마감' : '가상 모집 중'}</p>
      </div>
    </Card>
  )
}

function ExampleList({ meetings }: { meetings: Meeting[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const shown = meetings.slice(0, limit)
  return <>
    <p className={styles.count} role="status">조건에 맞는 예시 {meetings.length}건 · {shown.length}건 표시</p>
    {shown.length ? <ul aria-label="가상 모임 예시 목록" className={styles.grid}>
      {shown.map(meeting => <DemoCard key={meeting.id} meeting={meeting} />)}
    </ul> : <p className={styles.empty}>조건에 맞는 예시가 없어요. 지역이나 메뉴 필터를 바꿔 보세요.</p>}
    {limit < meetings.length && <div className={styles.more}><Button variant="secondary" onClick={() => setLimit(current => current + PAGE_SIZE)}>예시 더 보기 ({meetings.length - shown.length}건 남음)</Button></div>}
  </>
}

export function DemoMeetingGallery({ filter, now, initialExpanded }: { filter: MeetingFilter; now: number; initialExpanded: boolean }) {
  const [expanded, setExpanded] = useState(initialExpanded)
  const [cases] = useState(() => createDemoMeetingCases(now))
  const matches = useMemo(() => filterDemoMeetingCases(cases, filter, now), [cases, filter, now])
  return (
    <section className={styles.section} aria-labelledby="demo-meetings-title" data-demo-meetings="true">
      <div className={styles.header}>
        <div><h2 id="demo-meetings-title">예시 모임 {cases.length}건</h2>
          <p>서비스 화면 확인용 가상 데이터예요. 실제 모집글이 아니며 참여·채팅은 불가능해요.</p></div>
        <Button variant="secondary" size="sm" aria-expanded={expanded} aria-controls="demo-meetings-content" onClick={() => setExpanded(value => !value)}>{expanded ? '예시 접기' : '예시 펼치기'}</Button>
      </div>
      <div id="demo-meetings-content" hidden={!expanded}>
        {expanded && <ExampleList key={JSON.stringify(filter)} meetings={matches} />}
      </div>
    </section>
  )
}
