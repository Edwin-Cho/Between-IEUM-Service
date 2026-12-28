import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowDown, ShieldCheck } from 'lucide-react'
import { Badge, BrandArtwork, Button, Input, Modal, Skeleton, useToast, type BadgeVariant } from '../../components/ui'
import type { Meeting, Message } from '../../types/domain'
import { dayKey, errorMessage, formatChatDay, formatFullDate, formatTime, initialOf } from './format'
import { useChat, type ChatConnection } from './useChat'
import { readChatDraft, writeChatDraft } from './chatDraft'
import styles from './ChatPanel.module.css'

const CONNECTION_BADGE: Record<ChatConnection, { label: string; variant: BadgeVariant }> = {
  live: { label: '연결됨', variant: 'live' },
  connecting: { label: '연결 중…', variant: 'pending' },
  closed: { label: '연결 끊김', variant: 'closed' },
}

const QUICK_GREETINGS = ['안녕하세요, 약속 장소에서 봬요', '조금 일찍 도착할 것 같아요']

/** 맨 아래로 보는 중으로 여길 여유(px) — 이보다 위로 올려 읽는 중이면 새 메시지가 와도 스크롤하지 않음 */
const BOTTOM_THRESHOLD = 32

/** 작성창과 그 아래를 가리는 것(하단 탭 바·화면 키보드) 사이에 남길 여백 */
const COMPOSER_GAP = 12

/** 지금 화면에서 실제로 보이는 아래쪽 한계 — 고정된 하단 탭 바가 떠 있으면 그 윗변 */
function visibleBottom() {
  const viewport = window.visualViewport
  const viewportBottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight
  const nav = document.querySelector('header nav')
  if (!nav || getComputedStyle(nav).position !== 'fixed') return viewportBottom
  const navRect = nav.getBoundingClientRect()
  // 화면 키보드가 열려 탭 바가 접혀 있으면(display: none) 높이가 0
  return navRect.height > 0 ? Math.min(viewportBottom, navRect.top) : viewportBottom
}

interface ChatPanelProps {
  meeting: Meeting
  userId: string
  /** 마지막 메시지가 바뀌면 알림 — 대화방 목록의 둘째 줄 갱신용 */
  onLatestMessage?: (meetingId: string, message: Message) => void
}

/** 모임 채팅 — 새 메시지는 role=log 로 알리고 포커스는 옮기지 않습니다 */
export function ChatPanel(props: ChatPanelProps) {
  // 방 또는 사용자가 바뀌면 작성창과 진행 중 비동기 UI도 새로 시작합니다.
  return <ChatRoom key={JSON.stringify([props.userId, props.meeting.id])} {...props} />
}

function ChatRoom({ meeting, userId, onLatestMessage }: ChatPanelProps) {
  const toast = useToast()
  const headingId = useId()
  const inputId = useId()
  const logRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const { messages, loadState, loadError, connection, nicknames, reconnect, send } = useChat(meeting.id, userId)
  // 사용자·방에 해당하는 초안만 복원
  const [draft, setDraft] = useState(() => readChatDraft(meeting.id, userId))
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  const activeRef = useRef(false)
  const [hasNew, setHasNew] = useState(false)
  /** 목록을 맨 아래에서 보고 있는지 — 스크롤할 때만 갱신해, 새 메시지가 그려지기 전 위치를 기억 */
  const atBottomRef = useRef(true)
  /** 입력창에서 마지막으로 놓인 커서(선택) 위치 — 빠른 인사말을 그 자리에 넣음. null 이면 끝에 덧붙임 */
  const caretRef = useRef<{ start: number; end: number } | null>(null)
  const lastMessageId = useRef<string | null>(null)
  const [safetyOpen, setSafetyOpen] = useState(false)
  const inputDisabled = loadState !== 'ready'
  const badge = CONNECTION_BADGE[connection]

  useLayoutEffect(() => {
    activeRef.current = true
    return () => {
      activeRef.current = false
    }
  }, [])

  useEffect(() => {
    writeChatDraft(meeting.id, userId, draft)
  }, [meeting.id, userId, draft])

  const latest = messages.at(-1)
  useEffect(() => {
    if (latest) onLatestMessage?.(meeting.id, latest)
  }, [latest, meeting.id, onLatestMessage])

  const scrollToBottom = (behavior: ScrollBehavior = 'auto') => {
    const log = logRef.current
    if (!log) return
    log.scrollTo({ top: log.scrollHeight, behavior })
    atBottomRef.current = true
    setHasNew(false)
  }

  // 새 메시지: 맨 아래에서 보고 있었거나 내가 보낸 메시지면 맨 아래로 따라가고,
  // 위로 올려 지난 메시지를 읽는 중이면 위치를 그대로 두고 "새 메시지" 버튼만 보여 줌 (포커스 이동 없음)
  useLayoutEffect(() => {
    const log = logRef.current
    if (!log || loadState !== 'ready') return
    const last = messages.at(-1)
    const previousId = lastMessageId.current
    lastMessageId.current = last?.id ?? null
    if (!last || last.id === previousId) return
    // 첫 로드(이전 마지막 메시지 없음)·내 메시지·맨 아래에서 보는 중 → 따라감
    if (previousId === null || last.senderId === userId || atBottomRef.current) {
      log.scrollTop = log.scrollHeight
      atBottomRef.current = true
      setHasNew(false)
    } else {
      setHasNew(true)
    }
  }, [messages, loadState, userId])

  const onLogScroll = () => {
    const log = logRef.current
    if (!log) return
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight <= BOTTOM_THRESHOLD
    atBottomRef.current = atBottom
    if (atBottom) setHasNew(false)
  }

  const jumpToNew = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    scrollToBottom(reduce ? 'auto' : 'smooth')
  }

  // 작성 중에 새 메시지로 목록이 늘어 작성창이 가려지면, 가려진 만큼만 화면을 올림.
  // 포커스는 건드리지 않고, 작성창에 포커스가 없을 때(읽는 중)는 화면을 움직이지 않음
  useLayoutEffect(() => {
    const form = formRef.current
    if (!form || !form.contains(document.activeElement)) return
    const hidden = form.getBoundingClientRect().bottom - (visibleBottom() - COMPOSER_GAP)
    if (hidden > 0) window.scrollBy({ top: hidden, behavior: 'auto' })
  }, [messages.length])

  const submit = async (text: string) => {
    if (!activeRef.current || sendingRef.current || !text.trim()) return
    sendingRef.current = true
    setSending(true)
    try {
      await send(text)
      if (!activeRef.current) return
      // 보내는 동안 더 입력했으면 그 내용은 남김. 비우면 초안 저장 효과가 sessionStorage 키도 지움
      setDraft((current) => (current === text ? '' : current))
      caretRef.current = null
    } catch (error) {
      if (!activeRef.current) return
      // 작성 내용은 그대로 두고 재시도 제공
      toast.show({
        tone: 'error',
        message: errorMessage(error, '메시지를 보내지 못했어요.'),
        action: { label: '다시 시도', onClick: () => void submit(text) },
      })
    } finally {
      sendingRef.current = false
      if (activeRef.current) setSending(false)
    }
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submit(draft)
  }

  /** 입력창의 커서 위치 기억 (포커스를 잃어도 인사말을 그 자리에 넣기 위해) */
  const rememberCaret = (input: HTMLInputElement) => {
    caretRef.current = { start: input.selectionStart ?? input.value.length, end: input.selectionEnd ?? input.value.length }
  }

  // 빠른 인사말: 쓰던 내용은 지우지 않고 커서 자리에 끼워 넣음 (커서를 모르면 끝에 덧붙임). 보내지는 않음
  const insertGreeting = (text: string) => {
    const caret = caretRef.current
    const start = Math.min(caret?.start ?? draft.length, draft.length)
    const end = Math.min(caret?.end ?? draft.length, draft.length)
    const before = draft.slice(0, start)
    const after = draft.slice(end)
    const lead = before && !/\s$/.test(before) ? ' ' : ''
    const trail = after && !/^\s/.test(after) ? ' ' : ''
    const next = `${before}${lead}${text}${trail}${after}`.slice(0, 500)
    const position = Math.min(before.length + lead.length + text.length, next.length)
    setDraft(next)
    caretRef.current = { start: position, end: position }
    const input = document.getElementById(inputId) as HTMLInputElement | null
    if (!input) return
    input.focus()
    // 값이 반영된 다음 프레임에 커서를 넣은 글 뒤로
    requestAnimationFrame(() => input.setSelectionRange(position, position))
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // 한글 조합 중 Enter 는 글자 확정용 — 전송하지 않음
    if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) {
      event.preventDefault()
    }
  }

  return (
    <section aria-labelledby={headingId} className={styles.panel}>
      <div className={styles.header}>
        <div className={styles.headTop}>
          <h2 id={headingId} tabIndex={-1} data-detail-heading className={styles.heading}>
            {meeting.title}
            <span className="visually-hidden"> 모임 채팅</span>
          </h2>
          <time dateTime={meeting.meetAt} className={styles.datePill}>
            {formatFullDate(meeting.meetAt)}
          </time>
        </div>
        <div className={styles.status}>
          {/* 확정 인원 + 호스트 */}
          <span className={styles.members}>{meeting.confirmedCount + 1}명 참여</span>
          <Badge variant={badge.variant}>{badge.label}</Badge>
          <Button
            variant="ghost"
            size="sm"
            icon={<ShieldCheck size={16} aria-hidden="true" />}
            onClick={() => setSafetyOpen(true)}
          >
            안전 안내
          </Button>
          {connection === 'closed' && loadState === 'ready' && (
            <Button variant="secondary" size="sm" onClick={reconnect}>
              다시 연결
            </Button>
          )}
        </div>
      </div>

      <div className={styles.logWrap}>
        <div
          ref={logRef}
          onScroll={onLogScroll}
          role="log"
          aria-live="polite"
          aria-label="채팅 메시지"
          aria-busy={loadState === 'loading' || undefined}
          tabIndex={0}
          className={styles.log}
        >
          {loadState === 'loading' && (
            <div className={styles.skeletons}>
              <span className="visually-hidden">메시지를 불러오는 중</span>
              <Skeleton shape="rect" width="55%" height={56} />
              <Skeleton shape="rect" width="45%" height={44} className={styles.skeletonMine} />
              <Skeleton shape="rect" width="60%" height={56} />
            </div>
          )}

          {loadState === 'error' && (
            <div className={styles.error}>
              <p>{loadError}</p>
              <Button variant="secondary" size="sm" onClick={reconnect}>
                다시 시도
              </Button>
            </div>
          )}

          {loadState === 'ready' && messages.length === 0 && (
            <div className={styles.empty}>
              <BrandArtwork variant="empty" className={styles.emptyArt} />
              <p className={styles.emptyText}>첫 메시지를 남겨 보세요</p>
            </div>
          )}

          {loadState === 'ready' && messages.length > 0 && (
            <ol className={styles.messages}>
              {messages.map((message, index) => {
                const mine = message.senderId === userId
                const day = dayKey(message.createdAt)
                // 첫 메시지와 날짜가 바뀌는 메시지 앞에 날짜 구분선
                const newDay = index === 0 || dayKey(messages[index - 1].createdAt) !== day
                return (
                  <Fragment key={message.id}>
                    {newDay && (
                      <li className={styles.day}>
                        <time dateTime={day}>{formatChatDay(message.createdAt)}</time>
                      </li>
                    )}
                    <li className={mine ? `${styles.message} ${styles.mine}` : styles.message}>
                      {mine ? (
                        <span className="visually-hidden">내 메시지: </span>
                      ) : (
                        <span className={styles.face} aria-hidden="true">
                          {initialOf(nicknames[message.senderId] ?? '참여자')}
                        </span>
                      )}
                      <div className={styles.content}>
                        {!mine && <span className={styles.sender}>{nicknames[message.senderId] ?? '참여자'}</span>}
                        <div className={styles.line}>
                          <p className={styles.bubble}>{message.content}</p>
                          <time dateTime={message.createdAt} className={styles.time}>
                            {formatTime(message.createdAt)}
                          </time>
                        </div>
                      </div>
                    </li>
                  </Fragment>
                )
              })}
            </ol>
          )}
        </div>
        {hasNew && (
          <div className={styles.newWrap}>
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowDown size={16} aria-hidden="true" />}
              onClick={jumpToNew}
              className={styles.newButton}
            >
              새 메시지
            </Button>
          </div>
        )}
      </div>

      <div className={styles.composer}>
        <div className={styles.chips} role="group" aria-label="빠른 인사말 (입력창에 넣기)">
          {QUICK_GREETINGS.map((greeting) => (
            <button
              key={greeting}
              type="button"
              className={styles.chip}
              disabled={inputDisabled}
              onClick={() => insertGreeting(greeting)}
            >
              {greeting}
            </button>
          ))}
        </div>
        <form ref={formRef} noValidate onSubmit={onSubmit} className={styles.form}>
          <Input
            id={inputId}
            label="메시지"
            hideLabel
            placeholder="메시지를 입력하세요"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value)
              rememberCaret(event.target)
            }}
            onSelect={(event) => rememberCaret(event.currentTarget)}
            onKeyDown={onKeyDown}
            autoComplete="off"
            maxLength={500}
            disabled={inputDisabled}
            className={styles.input}
          />
          <Button
            type="submit"
            loading={sending}
            disabled={inputDisabled}
            className={styles.send}
          >
            보내기
          </Button>
        </form>
      </div>

      <Modal
        open={safetyOpen}
        onClose={() => setSafetyOpen(false)}
        title="안전 안내 · 신고 정책"
        footer={<Button onClick={() => setSafetyOpen(false)}>확인했어요</Button>}
      >
        <ul className={styles.safetyList}>
          <li>공개된 식당에서 만나요.</li>
          <li>개인 연락처·계좌 정보는 채팅에 남기지 마세요.</li>
          <li>
            불쾌한 메시지·노쇼는 신고할 수 있어요. 신고는 팀 운영 채널로 접수하고, MVP 단계에서는 호스트·운영진이
            검토해요.
          </li>
          <li>반복 신고 시 이용이 제한될 수 있어요.</li>
        </ul>
      </Modal>
    </section>
  )
}
