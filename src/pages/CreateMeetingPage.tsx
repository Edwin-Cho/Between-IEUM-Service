import { useEffect, useState } from 'react'
import { Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { Button, ButtonLink, Card, EmptyState } from '../components/ui'
import { dataSourceMode, repositories } from '../services'
import type { AuthUser, Meeting } from '../types/domain'
import { CreateGuide } from '../features/meetings/CreateGuide'
import { MeetingForm, MeetingFormSkeleton } from '../features/meetings/MeetingForm'
import { canonicalMeetingSearch, meetingPrefillIdentity, prefillFromSearchParams } from '../features/meetings/meetingFormModel'
import { useCurrentUser } from '../features/meetings/useCurrentUser'
import styles from '../features/meetings/meetings.module.css'

interface MeetingLoadResult {
  key: string
  meeting: Meeting | null
  error: string
}

/** 수정 모드에서 기존 모임을 조회하고 호스트 권한을 확인합니다. */
function EditMeetingSection({ meetingId, user }: { meetingId: string; user: AuthUser }) {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<MeetingLoadResult | null>(null)
  const requestKey = `${meetingId}:${attempt}`

  useEffect(() => {
    let active = true
    const key = `${meetingId}:${attempt}`
    repositories.meetings
      .getById(meetingId)
      .then((meeting) => {
        if (active) setResult({ key, meeting, error: '' })
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error && error.message ? error.message : '모임 정보를 불러오지 못했어요.'
        if (active) setResult({ key, meeting: null, error: message })
      })
    return () => {
      active = false
    }
  }, [meetingId, attempt])

  if (!result || result.key !== requestKey) return <MeetingFormSkeleton />

  if (result.error) {
    return (
      <Card padding="lg" className={styles.stateCard}>
        <p role="alert" className={styles.stateError}>
          {result.error}
        </p>
        <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
          다시 시도
        </Button>
      </Card>
    )
  }

  if (!result.meeting) {
    return (
      <EmptyState
        title="모임을 찾을 수 없어요"
        description="삭제되었거나 잘못된 모임 주소일 수 있어요."
        action={<ButtonLink to="/">모임 탐색으로</ButtonLink>}
      />
    )
  }

  if (result.meeting.hostId !== user.id) {
    return (
      <Card padding="lg" className={styles.stateCard}>
        <p role="alert" className={styles.stateError}>
          모임을 개설한 호스트만 모집글을 수정할 수 있어요.
        </p>
        <ButtonLink variant="secondary" to={`/meetings/${result.meeting.id}`}>
          모임 상세로 돌아가기
        </ButtonLink>
      </Card>
    )
  }

  return (
    <div className={styles.layout}>
      <MeetingForm key={JSON.stringify([user.id, result.meeting.id])} userId={user.id} meeting={result.meeting} />
      <CreateGuide />
    </div>
  )
}

export default function CreateMeetingPage() {
  const { user, loading } = useCurrentUser()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const editId = searchParams.get('edit')?.trim() || null
  const prefill = editId ? null : prefillFromSearchParams(searchParams, { allowSample: dataSourceMode === 'mock' })
  const prefillKey = meetingPrefillIdentity(prefill)
  const safeSearch = canonicalMeetingSearch(searchParams, prefill)
  if (location.search !== safeSearch) {
    return <Navigate to={{ pathname: location.pathname, search: safeSearch }} replace />
  }

  const redirectPath = encodeURIComponent(`${location.pathname}${safeSearch}`)

  let pageContent
  if (loading) {
    pageContent = <MeetingFormSkeleton />
  } else if (!user) {
    pageContent = (
      <Card as="section" padding="lg" className={styles.stateCard} aria-labelledby="create-login-title">
        <h2 id="create-login-title" className={styles.cardTitle}>
          로그인이 필요해요
        </h2>
        <p className={styles.stateText}>
          모임을 {editId ? '수정하려면' : '만들려면'} 먼저 로그인해 주세요. 로그인 후 이 화면으로 바로 돌아와요.
        </p>
        <ButtonLink to={`/profile?redirect=${redirectPath}`}>
          {editId ? '로그인하고 모임 수정하기' : '로그인하고 모임 만들기'}
        </ButtonLink>
      </Card>
    )
  } else if (editId) {
    pageContent = <EditMeetingSection key={editId} meetingId={editId} user={user} />
  } else {
    pageContent = (
      <div className={styles.layout}>
        <MeetingForm key={JSON.stringify([user.id, prefillKey, prefill?.values])} userId={user.id} prefill={prefill} />
        <CreateGuide />
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>{editId ? '모집글 수정' : '모임 만들기'}</h1>
        <p className={styles.subtitle}>
          {editId ? '변경된 약속 정보를 수정한 뒤 저장해 주세요.' : '메뉴와 약속 시간을 정해 함께 식사할 동행을 모집해요.'}
        </p>
      </header>
      {pageContent}
    </div>
  )
}
