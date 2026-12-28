import { useEffect, useId, useState } from 'react'
import { Badge, Button, SeatDots, Skeleton, useToast } from '../../components/ui'
import { repositories } from '../../services'
import type { Meeting, MeetingParticipant, ParticipantStatus } from '../../types/domain'
import { errorMessage, PARTICIPANT_BADGE } from './format'
import styles from './ParticipantManager.module.css'

interface ParticipantRow extends MeetingParticipant {
  nickname: string
}

interface ParticipantManagerProps {
  meeting: Meeting
  /** 승인·거절 후 목록(모임 상태 배지)을 다시 불러오도록 알림 */
  onChanged: () => void
}

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; rows: ParticipantRow[] }

async function loadRows(meetingId: string): Promise<ParticipantRow[]> {
  const participants = await repositories.meetings.listParticipants(meetingId)
  const active = participants.filter((p) => p.status !== 'CANCELLED')
  const nicknames = await repositories.auth.getNicknames(active.map((p) => p.userId)).catch(() => ({} as Record<string, string>))
  return active.map((p) => ({ ...p, nickname: nicknames[p.userId] ?? '참여자' }))
}

/** 호스트용 신청자 관리 — 대기 신청 승인/거절, 정원이 차면 승인 차단 */
export function ParticipantManager({ meeting, onChanged }: ParticipantManagerProps) {
  const toast = useToast()
  const headingId = useId()
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    loadRows(meeting.id)
      .then((rows) => {
        if (active) setState({ status: 'ready', rows })
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: errorMessage(error, '신청자 목록을 불러오지 못했어요.') })
      })
    return () => {
      active = false
    }
  }, [meeting.id, attempt])

  const reload = () => setAttempt((n) => n + 1)

  const rows = state.status === 'ready' ? state.rows : []
  const confirmed = rows.filter((r) => r.status === 'CONFIRMED').length
  const isFull = confirmed + 1 >= meeting.maxParticipants
  const isPast = Date.parse(meeting.meetAt) <= now
  const isClosed = meeting.status === 'CLOSED' || isPast
  const pendingCount = rows.filter((r) => r.status === 'PENDING').length

  const decide = async (row: ParticipantRow, status: Extract<ParticipantStatus, 'CONFIRMED' | 'CANCELLED'>) => {
    if (busyId) return
    setBusyId(row.id)
    try {
      await repositories.meetings.setParticipantStatus(row.id, status, row.joinedAt)
      toast.show({
        tone: 'success',
        message: status === 'CONFIRMED' ? `${row.nickname}님의 참여를 승인했어요.` : `${row.nickname}님의 신청을 거절했어요.`,
      })
    } catch (error) {
      toast.show({ tone: 'error', message: errorMessage(error, '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') })
    } finally {
      setBusyId(null)
      reload()
      onChanged()
    }
  }

  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <div className={styles.header}>
        <h2 id={headingId} tabIndex={-1} data-detail-heading className={styles.heading}>
          신청자 관리
        </h2>
        <p className={styles.capacity}>
          <SeatDots total={meeting.maxParticipants} taken={confirmed + 1} />
          <span>
            확정 {confirmed + 1}/{meeting.maxParticipants}명 <span className={styles.muted}>(호스트 포함)</span>
          </span>
        </p>
      </div>

      {state.status === 'loading' && (
        <div aria-busy="true" className={styles.list}>
          <span className="visually-hidden">신청자를 불러오는 중</span>
          <Skeleton shape="rect" height={56} />
          <Skeleton shape="rect" height={56} />
        </div>
      )}

      {state.status === 'error' && (
        <div className={styles.error}>
          <p>{state.message}</p>
          <Button variant="secondary" size="sm" onClick={reload}>
            다시 시도
          </Button>
        </div>
      )}

      {state.status === 'ready' && (
        <>
          {isFull && pendingCount > 0 && (
            <p className={styles.fullNote} role="note">
              정원이 찼어요. 더 이상 승인할 수 없어요.
            </p>
          )}
          {rows.length === 0 ? (
            <p className={styles.empty}>아직 신청자가 없어요.</p>
          ) : (
            <ul className={styles.list}>
              {rows.map((row) => {
                const badge = PARTICIPANT_BADGE[row.status]
                return (
                  <li key={row.id} className={styles.row}>
                    <div className={styles.who}>
                      <span className={styles.nickname}>{row.nickname}</span>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>
                    {row.status === 'PENDING' && (
                      <div className={styles.actions}>
                        <Button
                          size="sm"
                          onClick={() => void decide(row, 'CONFIRMED')}
                          disabled={isClosed || isFull || (busyId !== null && busyId !== row.id)}
                          loading={busyId === row.id}
                          aria-label={`${row.nickname}님 승인`}
                        >
                          승인
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void decide(row, 'CANCELLED')}
                          disabled={isPast || busyId !== null}
                          aria-label={`${row.nickname}님 거절`}
                        >
                          거절
                        </Button>
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
