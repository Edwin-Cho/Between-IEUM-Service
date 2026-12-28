import { useRef, useState } from 'react'
import { Button, Modal, useToast, type ButtonVariant } from '../../components/ui'
import { repositories } from '../../services'
import { errorMessage } from './format'

interface CancelJoinButtonProps {
  meetingId: string
  userId: string
  /** pending: 승인 대기 신청 취소 / confirmed: 확정 참여 취소 */
  kind: 'pending' | 'confirmed'
  onCancelled: () => void
}

const COPY = {
  pending: {
    button: '신청 취소',
    variant: 'danger' as ButtonVariant,
    title: '신청을 취소할까요?',
    description: '취소하면 호스트에게 보낸 참여 신청이 사라져요.',
    done: '참여 신청을 취소했어요.',
  },
  confirmed: {
    button: '참여 취소',
    variant: 'ghost' as ButtonVariant,
    title: '참여를 취소할까요?',
    description: '취소하면 이 모임의 채팅에서도 나가게 돼요.',
    done: '모임 참여를 취소했어요.',
  },
}

/** 신청·참여 취소 — 확인 창(첫 포커스 "돌아가기") → cancelJoin → join_cancelled 1회 기록 */
export function CancelJoinButton({ meetingId, userId, kind, onCancelled }: CancelJoinButtonProps) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const backRef = useRef<HTMLElement | null>(null)
  const copy = COPY[kind]

  const confirm = async () => {
    if (submitting) return
    setSubmitting(true)
    try {
      await repositories.meetings.cancelJoin(meetingId, userId)
      void repositories.analytics.track('join_cancelled', { meetingId, reason: 'user_cancelled' }, userId)
      setOpen(false)
      toast.show({ tone: 'success', message: copy.done })
      onCancelled()
    } catch (error) {
      toast.show({ tone: 'error', message: errorMessage(error, '취소하지 못했어요. 잠시 후 다시 시도해 주세요.') })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Button variant={copy.variant} size="sm" onClick={() => setOpen(true)}>
        {copy.button}
      </Button>
      <Modal
        open={open}
        onClose={() => !submitting && setOpen(false)}
        title={copy.title}
        description={copy.description}
        initialFocusRef={backRef}
        footer={
          <>
            {/* 첫 포커스를 안전한 "돌아가기" 버튼에 — Button 은 ref 를 받지 않아 감싼 요소에서 찾습니다 */}
            <span
              style={{ display: 'contents' }}
              ref={(el) => {
                backRef.current = el?.querySelector('button') ?? null
              }}
            >
              <Button variant="secondary" onClick={() => setOpen(false)} disabled={submitting}>
                돌아가기
              </Button>
            </span>
            <Button variant="danger" onClick={() => void confirm()} loading={submitting}>
              {copy.button}
            </Button>
          </>
        }
      />
    </>
  )
}
