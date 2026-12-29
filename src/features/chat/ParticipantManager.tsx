import { useEffect, useId, useRef, useState } from 'react'
import { Badge, Button, SeatDots, Skeleton } from '../../components/ui'
import { repositories } from '../../services'
import type { Meeting, MeetingParticipant, ParticipantStatus } from '../../types/domain'
import { useMountedMutation } from '../auth/useMountedMutation'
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

type LoadState = { status: 'loading' } | { status: 'error'; attempt: number; message: string } |
  { status: 'ready'; attempt: number; rows: ParticipantRow[] }
type Decision = Extract<ParticipantStatus, 'CONFIRMED' | 'CANCELLED'>

function meetingStartedAtAction(meetAt: string): boolean {
  return Date.parse(meetAt) <= Date.now()
}

async function loadRows(meetingId: string): Promise<ParticipantRow[]> {
  const participants = await repositories.meetings.listParticipants(meetingId)
  const active = participants.filter((p) => p.status !== 'CANCELLED')
  const nicknames = await repositories.auth.getNicknames(active.map((p) => p.userId)).catch(() => ({} as Record<string, string>))
  return active.map((p) => ({ ...p, nickname: nicknames[p.userId] ?? '참여자' }))
}

/** 호스트용 신청자 관리 — 대기 신청 승인/거절, 정원이 차면 승인 차단 */
export function ParticipantManager({ meeting, onChanged }: ParticipantManagerProps) {
  const headingId = useId()
  const panelRef = useRef<HTMLElement>(null)
  const mounted = useMountedMutation()
  const busyLock = useRef(false)
  const focusAfterDecision = useRef<string | null>(null)
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState<{ id: string; status: Decision } | null>(null)
  const [result, setResult] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [lastChanged, setLastChanged] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    let active = true
    loadRows(meeting.id)
      .then((rows) => {
        if (active) setState({ status: 'ready', attempt, rows })
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', attempt, message: errorMessage(error, '신청자 목록을 불러오지 못했어요.') })
      })
    return () => {
      active = false
    }
  }, [meeting.id, attempt])

  const reload = () => setAttempt((n) => n + 1)

  const rows = state.status === 'ready' ? state.rows : []
  const refreshing = state.status !== 'loading' && state.attempt !== attempt
  const blocked = Boolean(busy || refreshing)
  const confirmed = state.status === 'ready' ? rows.filter((r) => r.status === 'CONFIRMED').length : meeting.confirmedCount
  const isFull = confirmed + 1 >= meeting.maxParticipants
  const isPast = Date.parse(meeting.meetAt) <= now
  const isClosed = meeting.status === 'CLOSED' || isPast
  const pendingCount = rows.filter((r) => r.status === 'PENDING').length

  useEffect(() => {
    if (blocked || state.status === 'loading' || !focusAfterDecision.current) return
    const previousId = focusAfterDecision.current
    focusAfterDecision.current = null
    const active = document.activeElement
    const panel = panelRef.current
    // Don't move the user's focus if they deliberately left the management panel.
    if (!panel || (active !== document.body && !panel.contains(active))) return
    const options = Array.from(panel.querySelectorAll<HTMLButtonElement>('button[data-participant-action]:not(:disabled)'))
    const next = options.find((button) => button.dataset.participantId === previousId) ?? options[0]
    if (next) next.focus()
    else document.getElementById(headingId)?.focus()
  }, [blocked, state.status, headingId])

  const decide = async (row: ParticipantRow, status: Decision) => {
    if (busyLock.current || refreshing || isPast || meetingStartedAtAction(meeting.meetAt) || row.status !== 'PENDING' ||
        (status === 'CONFIRMED' && (isFull || isClosed))) return
    busyLock.current = true
    if (panelRef.current?.contains(document.activeElement)) focusAfterDecision.current = row.id
    setBusy({ id: row.id, status })
    setResult(null)
    setLastChanged(null)
    try {
      const actual = await repositories.meetings.setParticipantStatus(row.id, status, row.joinedAt)
      if (!mounted.current) return
      if (actual.id !== row.id || actual.status !== status) throw new Error('처리 결과를 확인하지 못했어요.')
      // Only the returned, server-confirmed row changes immediately. The list is
      // still re-fetched and every action stays locked while that read is pending.
      setState((previous) => previous.status !== 'ready' ? previous : {
        ...previous,
        rows: status === 'CANCELLED'
          ? previous.rows.filter((item) => item.id !== row.id)
          : previous.rows.map((item) => item.id === row.id ? { ...item, ...actual } : item),
      })
      setLastChanged(row.id)
      setResult({
        tone: 'success',
        text: status === 'CONFIRMED' ? `${row.nickname}님의 참여를 승인했어요.` : `${row.nickname}님의 신청을 거절했어요.`,
      })
    } catch (error) {
      if (mounted.current) setResult({ tone: 'error', text: errorMessage(error, '처리하지 못했어요. 잠시 후 다시 시도해 주세요.') })
    } finally {
      busyLock.current = false
      if (mounted.current) {
        setBusy(null)
        reload()
        onChanged()
      }
    }
  }

  return (
    <section ref={panelRef} aria-labelledby={headingId} className={styles.section}>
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

      {result && (
        <p className={result.tone === 'success' ? styles.success : styles.errorNotice}
          role={result.tone === 'success' ? 'status' : 'alert'}>{result.text}</p>
      )}
      {state.status === 'ready' && (
        <p className={styles.statusLine} role="status">
          {busy ? (busy.status === 'CONFIRMED' ? '승인 요청을 처리하고 있어요.' : '거절 요청을 처리하고 있어요.')
            : refreshing ? '최신 신청자 목록을 확인하는 중이에요.'
            : `승인 대기 ${pendingCount}명 · 참여 확정 ${confirmed}명`}
        </p>
      )}
      {state.status === 'loading' && (
        <div aria-busy="true" className={styles.list}>
          <span className="visually-hidden">신청자를 불러오는 중</span>
          <Skeleton shape="rect" height={56} />
          <Skeleton shape="rect" height={56} />
        </div>
      )}

      {state.status === 'error' && (
        <div className={styles.error}>
          <p role="alert">{state.message}</p>
          <Button variant="secondary" size="sm" loading={refreshing} loadingText="확인 중…" onClick={reload}>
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
            <ul className={styles.list} aria-busy={blocked || undefined}>
              {rows.map((row) => {
                const badge = PARTICIPANT_BADGE[row.status]
                return (
                  <li key={row.id} className={styles.row} data-changed={lastChanged === row.id || undefined}>
                    <div className={styles.who}>
                      <span className={styles.nickname}>{row.nickname}</span>
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                    </div>
                    {row.status === 'PENDING' && (
                      <div className={styles.actions}>
                        <Button
                          size="sm"
                          onClick={() => void decide(row, 'CONFIRMED')}
                          disabled={isClosed || isFull || blocked}
                          loading={busy?.id === row.id && busy.status === 'CONFIRMED'}
                          loadingText="승인 중…"
                          data-participant-action
                          data-participant-id={row.id}
                          aria-label={`${row.nickname}님 승인`}
                        >
                          승인
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void decide(row, 'CANCELLED')}
                          disabled={isPast || blocked}
                          loading={busy?.id === row.id && busy.status === 'CANCELLED'}
                          loadingText="거절 중…"
                          data-participant-action
                          data-participant-id={row.id}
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
