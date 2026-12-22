import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { Badge, Button, ButtonLink, Card, Modal, SeatDots, Skeleton, useToast } from '../../components/ui'
import { repositories } from '../../services'
import type { AuthUser, Meeting, MeetingParticipant } from '../../types/domain'
import styles from './JoinPanel.module.css'

export interface JoinPanelProps {
  meeting: Meeting
  isPast: boolean
  user: AuthUser | null
  userReady: boolean
  /** 현재 사용자의 신청 내역 (없으면 undefined) */
  myParticipation: MeetingParticipant | undefined
  /** 신청·취소 후 모임과 참여자를 다시 조회 */
  onChanged: () => void
}

function messageOf(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback
}

export function JoinPanel({ meeting, isPast, user, userReady, myParticipation, onChanged }: JoinPanelProps) {
  const toast = useToast()
  const { pathname } = useLocation()
  const [requesting, setRequesting] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const backId = useId()
  const joinId = useId()
  // 취소 성공 후 다시 불러온 화면에서 옮길 포커스 (트리거 버튼이 사라져 BODY 로 떨어지는 것 방지)
  const focusAfterCancel = useRef(false)

  // 확인 창이 열리면 안전한 "돌아가기"에 먼저 포커스 (Modal 의 기본 포커스 다음에 실행됨)
  useEffect(() => {
    if (!cancelOpen) return
    if (isPast) document.getElementById('join-panel-title')?.focus()
    else document.getElementById(backId)?.focus()
  }, [cancelOpen, backId, isPast])

  const confirmed = meeting.confirmedCount + 1
  const max = meeting.maxParticipants
  const isHost = user?.id === meeting.hostId
  const mine = myParticipation?.status

  // 모달이 닫히고(이전 포커스 복귀) 새 데이터로 신청 내역이 사라진 뒤에 실행 → "참여 신청" 버튼, 없으면 패널 제목
  useEffect(() => {
    if (!focusAfterCancel.current || mine === 'PENDING' || mine === 'CONFIRMED') return
    focusAfterCancel.current = false
    const join = document.getElementById(joinId) as HTMLButtonElement | null
    if (join && !join.disabled) join.focus()
    else document.getElementById('join-panel-title')?.focus()
  }, [mine, joinId])
  const manageHref = `/matches?meeting=${encodeURIComponent(meeting.id)}`

  const requestJoin = async () => {
    if (!user || !(Date.parse(meeting.meetAt) > Date.now())) return
    setRequesting(true)
    try {
      await repositories.meetings.requestJoin(meeting.id, user.id)
      toast.show({ tone: 'success', message: '참여를 신청했어요. 호스트 승인을 기다려 주세요.' })
      void repositories.analytics.track(
        'join_requested',
        { meetingId: meeting.id, menuCategory: meeting.menuCategory, location: meeting.location },
        user.id,
      )
    } catch (e) {
      toast.show({ tone: 'error', message: messageOf(e, '참여 신청에 실패했어요.') })
    } finally {
      setRequesting(false)
      onChanged()
    }
  }

  const cancelJoin = async () => {
    if (!user || !(Date.parse(meeting.meetAt) > Date.now())) return
    setCancelling(true)
    try {
      await repositories.meetings.cancelJoin(meeting.id, user.id)
      void repositories.analytics.track('join_cancelled', { meetingId: meeting.id, reason: 'user_cancelled' }, user.id)
      toast.show({ tone: 'success', message: '신청을 취소했어요.' })
      focusAfterCancel.current = true
    } catch (e) {
      toast.show({ tone: 'error', message: messageOf(e, '신청을 취소하지 못했어요.') })
    } finally {
      setCancelling(false)
      setCancelOpen(false)
      onChanged()
    }
  }

  let helper = '신청 후 호스트가 승인하면 참여가 확정돼요.'
  let cta: ReactNode
  if (!userReady) {
    cta = <Skeleton shape="rect" width="100%" height={44} />
  } else if (isHost) {
    helper = '신청 승인과 채팅은 내 모임에서 관리할 수 있어요.'
    cta = (
      <>
        <ButtonLink to={manageHref} fullWidth>
          내 모임에서 관리
        </ButtonLink>
        {!isPast && (
          <ButtonLink to={`/meetings/new?edit=${encodeURIComponent(meeting.id)}`} variant="secondary" fullWidth>
            모집글 수정
          </ButtonLink>
        )}
      </>
    )
  } else if (mine === 'PENDING') {
    helper = isPast ? '이미 끝난 모임이에요.' : '호스트가 승인하면 참여가 확정돼요.'
    cta = (
      <>
        <Badge variant="pending" className={styles.state}>
          승인 대기
        </Badge>
        {isPast ? (
          <p className={styles.closed}>이미 끝난 모임이라 신청을 취소할 수 없어요.</p>
        ) : (
          <Button variant="secondary" fullWidth onClick={() => setCancelOpen(true)}>
            신청 취소
          </Button>
        )}
      </>
    )
  } else if (mine === 'CONFIRMED') {
    helper = isPast ? '이미 끝난 모임이에요. 지난 대화는 채팅방에서 볼 수 있어요.' : '참여가 확정됐어요. 채팅방에서 인사를 나눠 보세요.'
    cta = (
      <>
        <Badge variant="confirmed" className={styles.state}>
          참여 확정
        </Badge>
        <ButtonLink to={manageHref} fullWidth>
          채팅하러 가기
        </ButtonLink>
        {isPast ? (
          <p className={styles.closed}>이미 끝난 모임이라 참여를 취소할 수 없어요.</p>
        ) : (
          <Button variant="ghost" fullWidth onClick={() => setCancelOpen(true)}>
            참여 취소
          </Button>
        )}
      </>
    )
  } else if (isPast || meeting.status !== 'OPEN') {
    helper = isPast ? '이미 지난 모임이에요.' : meeting.status === 'FULL' ? '정원이 찼어요.' : '모집이 끝났어요.'
    cta = (
      <Button id={joinId} fullWidth disabled>
        참여 신청
      </Button>
    )
  } else if (!user) {
    helper = '로그인하면 바로 참여를 신청할 수 있어요.'
    cta = (
      <ButtonLink to={`/profile?redirect=${encodeURIComponent(pathname)}`} fullWidth>
        로그인하고 신청하기
      </ButtonLink>
    )
  } else {
    cta = (
      <Button id={joinId} fullWidth loading={requesting} loadingText="신청하는 중…" onClick={requestJoin}>
        참여 신청
      </Button>
    )
  }

  return (
    <Card as="section" padding="lg" className={styles.panel} aria-labelledby="join-panel-title">
      <h2 id="join-panel-title" className={styles.title} tabIndex={-1}>
        이 모임에 참여하기
      </h2>
      {/* 정원: 글자 한 줄 + 좌석 점(시그니처, 확정된 자리는 코랄 점과 선) */}
      <div className={styles.capacity}>
        <div className={styles.countRow}>
          <span className={styles.countLabel}>확정 인원</span>
          <strong className={`${styles.countValue} tabularNums`}>
            {confirmed}/{max}명
          </strong>
        </div>
        <SeatDots total={max} taken={confirmed} size="lg" />
      </div>
      <p className={styles.helper} role="status">{helper}</p>
      <div className={styles.actions}>{cta}</div>
      <p className={styles.trust}>
        <ShieldCheck size={16} aria-hidden="true" className={styles.trustIcon} />
        공개 식당 만남 · 각자 1/N 정산 · 호스트 승인
      </p>

      <Modal
        open={cancelOpen && !isPast}
        onClose={() => !cancelling && setCancelOpen(false)}
        title="신청을 취소할까요?"
        description={
          mine === 'CONFIRMED'
            ? '확정된 자리가 다른 사람에게 돌아가요. 다시 참여하려면 새로 신청해야 해요.'
            : '취소한 뒤에도 모집 중이면 다시 신청할 수 있어요.'
        }
        footer={
          <>
            <Button id={backId} variant="secondary" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              돌아가기
            </Button>
            <Button variant="danger" loading={cancelling} onClick={cancelJoin}>
              신청 취소
            </Button>
          </>
        }
      />
    </Card>
  )
}
