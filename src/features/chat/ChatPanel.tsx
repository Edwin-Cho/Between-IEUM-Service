import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { ArrowDown, Check, SendHorizontal, ShieldCheck } from 'lucide-react'
import { Badge, BrandArtwork, Button, Input, Modal, Skeleton, type BadgeVariant } from '../../components/ui'
import type { Meeting, Message } from '../../types/domain'
import { dayKey, errorMessage, formatChatDay, formatFullDate, formatTime, initialOf } from './format'
import { useChat, type ChatConnection } from './useChat'
import { readChatDraft, writeChatDraft } from './chatDraft'
import { captureChatReadAnchor, chatMessageDelta, isChatAtBottom, restoreChatReadAnchor, type ChatReadAnchor } from './chatScrollModel'
import styles from './ChatPanel.module.css'

const CONNECTION_BADGE: Record<ChatConnection, { label: string; variant: BadgeVariant }> = {
  live: { label: '연결됨', variant: 'live' },
  connecting: { label: '연결 중…', variant: 'pending' },
  closed: { label: '연결 끊김', variant: 'closed' },
}

const QUICK_GREETINGS = ['안녕하세요, 약속 장소에서 봬요', '조금 일찍 도착할 것 같아요']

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

/** 모임 채팅 — 초기 내역과 새 메시지를 구분하고, 새 메시지가 와도 포커스를 옮기지 않습니다. */
export function ChatPanel(props: ChatPanelProps) {
  // 방 또는 사용자가 바뀌면 작성창과 진행 중 비동기 UI도 새로 시작합니다.
  return <ChatRoom key={JSON.stringify([props.userId, props.meeting.id])} {...props} />
}

type SendFeedback =
  | { kind: 'idle' | 'pending' | 'sent' }
  | { kind: 'uncertain' | 'reviewing'; message: string }

function ChatRoom({ meeting, userId, onLatestMessage }: ChatPanelProps) {
  const headingId = useId()
  const inputId = useId()
  const scrollHintId = useId()
  const [scrollable, setScrollable] = useState(false)
  const logRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const { messages, loadState, loadError, connection, nicknames, entryMessageIds, historyReady, reconnect, send } = useChat(meeting.id, userId)
  // 사용자·방에 해당하는 초안만 복원
  const [draft, setDraft] = useState(() => readChatDraft(meeting.id, userId))
  const [sendFeedback, setSendFeedback] = useState<SendFeedback>({ kind: 'idle' })
  const sending = sendFeedback.kind === 'pending'
  const sendNeedsReview = sendFeedback.kind === 'uncertain' || (sendFeedback.kind === 'reviewing' && !historyReady)
  const sendingRef = useRef(false)
  const activeRef = useRef(false)
  const [newCount, setNewCount] = useState(0)
  const [notice, setNotice] = useState({ id: 0, text: '' })
  /** 새 메시지가 그려지기 전 위치를 기억하고 위쪽 메시지를 읽고 있으면 유지. */
  const atBottomRef = useRef(true)
  const anchorRef = useRef<ChatReadAnchor | null>(null)
  const jumpingRef = useRef(false)
  const previousIds = useRef<Set<string> | null>(null)
  /** 입력창에서 마지막으로 놓인 커서(선택) 위치 — 빠른 인사말을 그 자리에 넣음. null 이면 끝에 덧붙임 */
  const caretRef = useRef<{ start: number; end: number } | null>(null)
  const [safetyOpen, setSafetyOpen] = useState(false)
  const inputDisabled = loadState !== 'ready'
  const hasMessages = messages.length > 0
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
    jumpingRef.current = behavior === 'smooth' && !isChatAtBottom(log)
    log.scrollTo({ top: log.scrollHeight, behavior })
    atBottomRef.current = true
    if (!jumpingRef.current) anchorRef.current = captureChatReadAnchor(log)
    setNewCount(0)
  }

  // History hydration is the baseline. Genuine newly inserted IDs (including
  // catch-up) update the count; the active reading anchor is preserved.
  useLayoutEffect(() => {
    const log = logRef.current
    if (!log) return
    if (loadState !== 'ready') {
      if (messages.length === 0) {
        previousIds.current = null
        anchorRef.current = null
        atBottomRef.current = true
        // Clear the old presentation state after this commit; the non-ready
        // rendering below already hides it immediately.
        queueMicrotask(() => {
          if (activeRef.current && previousIds.current === null) {
            setNewCount(0)
            setNotice((prev) => ({ ...prev, text: '' }))
          }
        })
      }
      return
    }
    const delta = chatMessageDelta(previousIds.current, messages)
    previousIds.current = delta.ids
    const following = delta.initial || atBottomRef.current
    if (following) {
      log.scrollTop = log.scrollHeight
      atBottomRef.current = true
      jumpingRef.current = false
      setNewCount(0)
    } else {
      restoreChatReadAnchor(log, anchorRef.current)
      if (delta.added.length) setNewCount((count) => count + delta.added.length)
    }
    anchorRef.current = captureChatReadAnchor(log)

    const incoming = delta.added.filter((message) => message.senderId !== userId)
    if (incoming.length) {
      const message = incoming.at(-1)!
      const text = following && incoming.length === 1
        ? `${nicknames[message.senderId] ?? '참여자'}: ${message.content}`
        : `새 메시지 ${incoming.length}개가 도착했어요.`
      setNotice((prev) => ({ id: prev.id + 1, text }))
    }
  }, [messages, loadState, userId, nicknames])

  // Preserve the same anchor through wrapping, nickname updates and viewport
  // resizing; following the conversation is deliberate, not page auto-scroll.
  useLayoutEffect(() => {
    const log = logRef.current
    if (!log || loadState !== 'ready' || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (!activeRef.current) return
      setScrollable(log.scrollHeight > log.clientHeight + 1)
      if (atBottomRef.current) log.scrollTop = log.scrollHeight
      else restoreChatReadAnchor(log, anchorRef.current)
      anchorRef.current = captureChatReadAnchor(log)
    })
    observer.observe(log)
    const list = log.querySelector('ol')
    if (list) observer.observe(list)
    return () => observer.disconnect()
  }, [loadState, hasMessages])

  const onLogScroll = () => {
    const log = logRef.current
    if (!log || loadState !== 'ready') return
    const atBottom = isChatAtBottom(log)
    anchorRef.current = captureChatReadAnchor(log)
    if (jumpingRef.current && !atBottom) return
    jumpingRef.current = false
    atBottomRef.current = atBottom
    if (atBottom) setNewCount(0)
  }

  const interruptJump = () => { jumpingRef.current = false }

  const jumpToNew = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    logRef.current?.focus({ preventScroll: true })
    scrollToBottom(reduce ? 'auto' : 'smooth')
  }

  // Reveal only the focused composer when the soft keyboard changes the viewport.
  // A received message is never itself a reason to scroll the whole page.
  useEffect(() => {
    const form = formRef.current
    const viewport = window.visualViewport
    if (!form) return
    let frame = 0
    const exposeInput = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        if (!form.contains(document.activeElement)) return
        const hidden = form.getBoundingClientRect().bottom - (visibleBottom() - COMPOSER_GAP)
        if (hidden > 1) window.scrollBy({ top: hidden, behavior: 'instant' })
      })
    }
    form.addEventListener('focusin', exposeInput)
    viewport?.addEventListener('resize', exposeInput)
    return () => {
      cancelAnimationFrame(frame)
      form.removeEventListener('focusin', exposeInput)
      viewport?.removeEventListener('resize', exposeInput)
    }
  }, [])

  const submit = async (text: string) => {
    if (!activeRef.current || sendingRef.current || inputDisabled || sendNeedsReview || !text.trim()) return
    const returnFocus = formRef.current?.contains(document.activeElement) ?? false
    sendingRef.current = true
    setSendFeedback({ kind: 'pending' })
    try {
      await send(text)
      if (!activeRef.current) return
      // 보내는 동안 더 입력했으면 그 내용은 남김. 비우면 초안 저장 효과가 sessionStorage 키도 지움
      setDraft((current) => (current === text ? '' : current))
      caretRef.current = null
      setSendFeedback({ kind: 'sent' })
      // Only an acknowledged send from this composer deliberately follows the
      // bottom (own messages received from another tab do not force it).
      scrollToBottom('auto')
      if (returnFocus && (document.activeElement === document.body || formRef.current?.contains(document.activeElement))) {
        document.getElementById(inputId)?.focus({ preventScroll: true })
      }
    } catch (error) {
      if (!activeRef.current) return
      // Without an idempotency key a transport failure may have committed.
      // Never auto-retry or pretend that the server definitely rejected it.
      setSendFeedback({ kind: 'uncertain', message: '전송 결과 확인 필요: ' + errorMessage(error, '응답을 확인하지 못했어요.') })
    } finally {
      sendingRef.current = false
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
    if (sendFeedback.kind === 'sent') setSendFeedback({ kind: 'idle' })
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
          {(connection === 'closed' || loadError) && loadState === 'ready' && (
            <Button variant="secondary" size="sm" onClick={reconnect}>
              다시 연결
            </Button>
          )}
        </div>
      </div>
      {loadState === 'ready' && loadError && <p role="status" className={styles.refreshNotice}>대화 갱신 실패: {loadError} 마지막 조회 내역을 보여 드려요.</p>}

      <div id={scrollHintId} className={styles.scrollGuide}>
        <strong>대화 내역</strong>
        <span>{scrollable ? '메시지는 안쪽에서, 페이지는 바깥에서 스크롤해요.' : '이전 메시지가 쌓이면 여기에서 스크롤해요.'}</span>
      </div>
      <div className={styles.logWrap}>
        <div
          ref={logRef}
          onScroll={onLogScroll}
          onWheel={interruptJump}
          onPointerDown={interruptJump}
          onTouchStart={interruptJump}
          onKeyDown={interruptJump}
          role="log"
          aria-live="off"
          aria-label="채팅 메시지"
          aria-describedby={scrollHintId}
          data-scrollable={scrollable || undefined}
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
                    <li className={mine ? `${styles.message} ${styles.mine}` : styles.message}
                      data-chat-message-id={message.id}
                      data-chat-entry={entryMessageIds.includes(message.id) ? (mine ? 'outgoing' : 'incoming') : undefined}
                    >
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
        <p className="visually-hidden" role="status" aria-atomic="true" data-testid="chat-incoming-announcement"><span key={notice.id}>{loadState === 'ready' ? notice.text : ''}</span></p>
        {loadState === 'ready' && newCount > 0 && (
          <div className={styles.newWrap}>
            <Button
              variant="secondary"
              size="sm"
              icon={<ArrowDown size={16} aria-hidden="true" />}
              onClick={jumpToNew}
              className={styles.newButton}
            >
              새 메시지 {newCount > 99 ? '99+' : newCount}개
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
              if (sendFeedback.kind === 'sent') setSendFeedback({ kind: 'idle' })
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
            loadingText="전송 중…"
            disabled={inputDisabled || sendNeedsReview || !draft.trim()}
            icon={<SendHorizontal size={17} aria-hidden="true" className={styles.sendIcon} />}
            className={styles.send}
            data-chat-send-ready={!inputDisabled && !sendNeedsReview && !sending && Boolean(draft.trim())}
          >
            보내기
          </Button>
        </form>
        <div className={styles.composerMeta}>
          <span role="status" className={styles.sendStatus} data-testid="chat-send-status" data-state={sendFeedback.kind}>
            {sending ? '전송 응답을 기다리는 중…' : sendFeedback.kind === 'sent' ? <><Check size={14} aria-hidden="true" /> 전송 완료</> : ''}
          </span>
          <span aria-hidden="true" className={styles.charCount}>{draft.length}/500</span>
        </div>
        {(sendFeedback.kind === 'uncertain' || sendFeedback.kind === 'reviewing') && (
          <div className={styles.sendWarning}>
            <p role="alert">{sendFeedback.message} {sendFeedback.kind === 'reviewing' && historyReady ? '같은 메시지가 있는지 확인하고 필요한 경우에만 직접 보내 주세요.' : '중복을 피하려면 먼저 대화 내역을 확인해 주세요.'}</p>
            <Button variant="secondary" size="sm" disabled={sendFeedback.kind === 'reviewing' && !historyReady && !loadError} onClick={() => { setSendFeedback({ ...sendFeedback, kind: 'reviewing' }); reconnect() }}>
              대화 내역 {sendFeedback.kind === 'reviewing' && historyReady ? '다시 확인' : '확인'}
            </Button>
          </div>
        )}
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
