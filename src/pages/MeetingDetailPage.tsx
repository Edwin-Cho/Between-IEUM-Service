import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PagePlaceholder } from '../app/PagePlaceholder'
import { repositories } from '../services'
import type { Meeting } from '../types/domain'

type LoadState = { status: 'loading' } | { status: 'done'; meeting: Meeting | null } | { status: 'error'; message: string }

/** Phase 0 임시 화면: 모임 조회 확인용 (팀원 B가 상세·신청 UI로 교체) */
export default function MeetingDetailPage() {
  const { id = '' } = useParams()
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    let active = true
    repositories.meetings
      .getById(id)
      .then((meeting) => active && setState({ status: 'done', meeting }))
      .catch(
        (e: unknown) =>
          active && setState({ status: 'error', message: e instanceof Error ? e.message : '모임을 불러오지 못했어요.' }),
      )
    return () => {
      active = false
    }
  }, [id])

  return (
    <PagePlaceholder
      title="모임 상세"
      route="/meetings/:id"
      owner="팀원 B · feat/meeting-discovery"
      description="일정·장소·인원 현황과 호스트 정보를 확인하고 참여를 신청하거나 취소해요."
    >
      {state.status === 'loading' && <p aria-live="polite">불러오는 중…</p>}
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {state.status === 'done' && state.meeting && (
        <p>
          <strong>{state.meeting.title}</strong> — {state.meeting.location} ·{' '}
          {new Date(state.meeting.meetAt).toLocaleString('ko-KR')}
        </p>
      )}
      {state.status === 'done' && !state.meeting && (
        <p>
          모임을 찾을 수 없어요. <Link to="/">홈으로 돌아가기</Link>
        </p>
      )}
    </PagePlaceholder>
  )
}
