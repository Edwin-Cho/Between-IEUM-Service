import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PagePlaceholder } from '../app/PagePlaceholder'
import { repositories } from '../services'
import type { Meeting } from '../types/domain'

/** Phase 0 임시 화면: Repository 연결 확인용 모임 제목 목록 (팀원 B가 피드·필터 UI로 교체) */
export default function HomePage() {
  const [meetings, setMeetings] = useState<Meeting[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    repositories.meetings
      .list()
      .then((list) => active && setMeetings(list))
      .catch((e: unknown) => active && setError(e instanceof Error ? e.message : '모임을 불러오지 못했어요.'))
    return () => {
      active = false
    }
  }, [])

  return (
    <PagePlaceholder
      title="함께 식사할 모임"
      route="/"
      owner="팀원 B · feat/meeting-discovery"
      description="메뉴·지역·날짜·모집 상태 필터와 키워드 검색으로 조건이 맞는 모임을 찾아요."
    >
      {error && <p role="alert">{error}</p>}
      {!error && meetings === null && <p aria-live="polite">불러오는 중…</p>}
      {meetings && (
        <ul>
          {meetings.map((m) => (
            <li key={m.id}>
              <Link to={`/meetings/${m.id}`}>{m.title}</Link> — {m.menuCategory} · {m.status} ·{' '}
              {m.confirmedCount + 1}/{m.maxParticipants}명
            </li>
          ))}
        </ul>
      )}
    </PagePlaceholder>
  )
}
