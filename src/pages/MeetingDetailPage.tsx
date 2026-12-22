import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { Badge, Button, ButtonLink, Card, EmptyState, Skeleton } from '../components/ui'
import { JoinPanel } from '../features/discovery/JoinPanel'
import { MeetingInfoCard } from '../features/discovery/MeetingInfoCard'
import styles from '../features/discovery/MeetingDetail.module.css'
import { FEED_RESTORE_STATE, readFeedReturn } from '../features/discovery/feedReturn'
import { STATUS_BADGE, formatCost, formatMeetAtLong, placeOf } from '../features/discovery/format'
import { useCurrentUser } from '../features/discovery/useCurrentUser'
import { useMeetingClock } from '../features/discovery/useMeetingClock'
import { useMeetingDetail } from '../features/discovery/useMeetingDetail'
import { repositories } from '../services'

export default function MeetingDetailPage() {
  const { id = '' } = useParams()
  const { user, ready: userReady } = useCurrentUser()
  const { detail, refreshing, reload } = useMeetingDetail(id, userReady ? user?.id ?? null : undefined)

  // meeting_viewed — 불러온 모임 id 마다 한 번 (StrictMode 이중 실행 방지)
  const viewedId = useRef<string | null>(null)
  const viewed = detail.status === 'ready' ? detail.meeting : null
  const start = viewed ? Date.parse(viewed.meetAt) : Infinity
  const now = useMeetingClock(start)
  const isPast = !(start > now)
  useEffect(() => {
    if (!viewed || !userReady || viewedId.current === viewed.id) return
    viewedId.current = viewed.id
    void repositories.analytics.track(
      'meeting_viewed',
      { meetingId: viewed.id, menuCategory: viewed.menuCategory, status: isPast ? 'CLOSED' : viewed.status },
      user?.id ?? null,
    )
  }, [viewed, userReady, user, isPast])

  // 피드에서 왔으면 같은 필터(쿼리)로 돌아가고, 피드가 목록을 받은 뒤 스크롤 위치를 복원
  const [feedReturn] = useState(readFeedReturn)
  const back = (
    <ButtonLink
      to={{ pathname: '/', search: feedReturn?.search ?? '' }}
      state={feedReturn ? FEED_RESTORE_STATE : undefined}
      variant="ghost"
      size="sm"
      icon={<ArrowLeft size={18} aria-hidden="true" />}
      className={styles.back}
    >
      모임 둘러보기
    </ButtonLink>
  )

  // 로딩 화면도 실제와 같은 순서·같은 4:3 사진 틀 (모바일: 요약 → 참여 패널 → 정보)
  if (detail.status === 'loading') {
    return (
      <div className={styles.page} aria-busy="true">
        {back}
        <span className="visually-hidden">모임 정보를 불러오는 중…</span>
        <div className={styles.heading}>
          <Skeleton width="60%" height={36} />
          <Skeleton width="45%" />
        </div>
        <div className={styles.columns}>
          <Card padding="lg" className={styles.panelSkeleton}>
            <Skeleton width="60%" height={24} />
            <Skeleton shape="rect" width="100%" height={44} />
          </Card>
          <Card padding="lg" className={styles.info}>
            <Skeleton width="30%" height={24} />
            <div className={styles.overview}>
              <div className={`${styles.photo} ${styles.skeletonPhoto}`}>
                <Skeleton shape="rect" width="100%" height="100%" />
              </div>
              <Skeleton shape="rect" width="100%" height={180} />
            </div>
          </Card>
        </div>
      </div>
    )
  }

  if (detail.status === 'notfound') {
    return (
      <div className={styles.page}>
        {back}
        <EmptyState
          title="모임을 찾을 수 없어요"
          description="주소가 잘못되었거나 삭제된 모임이에요."
          action={<ButtonLink to="/">모임 둘러보기</ButtonLink>}
        />
      </div>
    )
  }

  if (detail.status === 'error') {
    return (
      <div className={styles.page}>
        {back}
        <div className={styles.error} role="alert">
          <p>{detail.message}</p>
          <Button variant="secondary" onClick={reload}>
            다시 시도
          </Button>
        </div>
      </div>
    )
  }

  const { meeting, participants, host } = detail
  const status = STATUS_BADGE[isPast ? 'CLOSED' : meeting.status]
  const myParticipation = participants === null ? null : participants.find((p) => p.userId === user?.id)
  const summary = [
    formatMeetAtLong(meeting.meetAt),
    placeOf(meeting.location),
    meeting.estimatedCost == null ? '예상 비용 미정' : formatCost(meeting.estimatedCost),
  ]

  // 참여 패널을 정보 카드보다 먼저 둠: 모바일은 요약 바로 아래(첫 화면에 신청 버튼), 960px+ 는 오른쪽 열
  return (
    <div className={styles.page}>
      {back}
      <div className={styles.heading}>
        <div className={styles.titleRow}>
          <h1 className={styles.title}>{meeting.title}</h1>
          <Badge variant={status.variant}>{status.label}</Badge>
        </div>
        <p className={`${styles.summary} tabularNums`}>
          {summary.map((part, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <span className={i === 0 ? `${styles.summaryPart} ${styles.summaryWhen}` : styles.summaryPart}>{part}</span>
            </span>
          ))}
        </p>
      </div>

      <div className={styles.columns}>
        <JoinPanel
          key={meeting.meetAt}
          refreshing={refreshing}
          isPast={isPast}
          meeting={meeting}
          user={user}
          userReady={userReady}
          myParticipation={myParticipation}
          onChanged={reload}
        />
        <MeetingInfoCard meeting={meeting} host={host} />
      </div>
    </div>
  )
}
