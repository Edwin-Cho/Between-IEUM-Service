import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, EmptyState, SegmentedTabs, Skeleton } from '../components/ui'
import { repositories } from '../services'
import type { Meeting, Message, ParticipantStatus } from '../types/domain'
import { CancelJoinButton } from '../features/chat/CancelJoinButton'
import { ChatPanel } from '../features/chat/ChatPanel'
import { errorMessage, formatFullDate, MEETING_BADGE, PARTICIPANT_BADGE } from '../features/chat/format'
import { MeetingCalendar, type CalendarMeeting } from '../features/chat/MeetingCalendar'
import { MeetingList, type MeetingListItem } from '../features/chat/MeetingList'
import { ParticipantManager } from '../features/chat/ParticipantManager'
import { useCurrentUser } from '../features/chat/useCurrentUser'
import { demoUnreadCount, markDemoRead } from '../features/chat/demo' // DEMO-DUMMY
import { DemoUnreadNote } from '../features/chat/demo/DemoUnreadNote' // DEMO-DUMMY
import styles from '../features/chat/MatchesPage.module.css'

type TabId = 'joined' | 'hosted'

const TABS: { id: TabId; label: string }[] = [
  { id: 'joined', label: '참여한 모임' },
  { id: 'hosted', label: '내가 만든 모임' },
]

interface MyMeetings {
  userId: string
  hosted: Meeting[]
  joined: Meeting[]
  /** 참여한 모임별 내 신청 상태 */
  myStatus: Record<string, ParticipantStatus>
  /** 대화할 수 있는 방(내가 만든 모임 · 확정된 모임)의 마지막 메시지 — 목록 둘째 줄 */
  lastMessages: Record<string, Message>
  /** 불러온 시각 — 기본 선택(가장 가까운 예정 모임)의 기준 */
  loadedAt: number
}

type LoadState = { status: 'loading' } | { status: 'error'; userId: string; requestKey: string; message: string } |
  { status: 'ready'; requestKey: string; data: MyMeetings }

async function loadMyMeetings(userId: string): Promise<MyMeetings> {
  const { hosted, joined, myStatus } = await repositories.meetings.listMine(userId)
  const roomIds = [...hosted, ...joined.filter((m) => myStatus[m.id] === 'CONFIRMED')].map((m) => m.id)
  // Preview failures must not block the room list.
  const lastMessages = await repositories.chat.listLastMessages(roomIds).catch(() => ({}))
  return { userId, hosted, joined, myStatus, lastMessages, loadedAt: Date.now() }
}

/** 목록 순서: 예정 모임(가까운 순) → 지난 모임(최근 순) */
function sortForList(meetings: Meeting[], now: number): { meeting: Meeting; past: boolean }[] {
  const withTime = meetings.map((meeting) => ({ meeting, at: Date.parse(meeting.meetAt) }))
  const upcoming = withTime.filter((m) => m.at >= now).sort((a, b) => a.at - b.at)
  const past = withTime.filter((m) => m.at < now).sort((a, b) => b.at - a.at)
  return [
    ...upcoming.map(({ meeting }) => ({ meeting, past: false })),
    ...past.map(({ meeting }) => ({ meeting, past: true })),
  ]
}

/** 기본 선택: 가장 가까운 예정 모임 → 없으면 가장 최근에 지난 모임 */
function defaultMeeting(meetings: Meeting[], now: number): Meeting | null {
  let upcoming: Meeting | null = null
  let past: Meeting | null = null
  for (const meeting of meetings) {
    const at = Date.parse(meeting.meetAt)
    if (at >= now) {
      if (!upcoming || at < Date.parse(upcoming.meetAt)) upcoming = meeting
    } else if (!past || at > Date.parse(past.meetAt)) {
      past = meeting
    }
  }
  return upcoming ?? past
}

function PageHeader() {
  const [today] = useState(() => Date.now())
  return (
    <header className={styles.pageHeader}>
      <h1 className={styles.title}>내 모임</h1>
      <p className={styles.date}>
        <time dateTime={new Date(today).toISOString().slice(0, 10)}>{formatFullDate(today)}</time>
      </p>
    </header>
  )
}

export default function MatchesPage() {
  const { user, loading: userLoading } = useCurrentUser()
  const [searchParams, setSearchParams] = useSearchParams()
  const paramId = searchParams.get('meeting')
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [tabChoice, setTabChoice] = useState<TabId | null>(null)
  /** 열려 있는 채팅에서 받은 최신 메시지 — 불러온 마지막 메시지보다 새것이면 목록에 반영 */
  const userId = user?.id ?? null
  const requestKey = JSON.stringify([userId, reloadKey])
  const [liveLast, setLiveLast] = useState<{ userId: string | null; messages: Record<string, Message> }>({ userId: null, messages: {} })
  const onLatestMessage = useCallback((meetingId: string, message: Message) => {
    setLiveLast((prev) => {
      const messages = prev.userId === userId ? prev.messages : {}
      if (messages[meetingId]?.id === message.id) return prev
      return { userId, messages: { ...messages, [meetingId]: message } }
    })
  }, [userId])
  /** 사용자가 목록에서 고르거나 ?meeting= 로 직접 진입한 모임 id */
  const focusTarget = useRef<string | null>(paramId)
  const cancelledFocus = useRef<{ userId: string; meetingId: string } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!userId) return
    let active = true
    loadMyMeetings(userId)
      .then((data) => {
        if (active) setState({ status: 'ready', requestKey, data })
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', userId, requestKey, message: errorMessage(error, '내 모임을 불러오지 못했어요.') })
      })
    return () => {
      active = false
    }
  }, [userId, requestKey])

  // 명시적 선택 후 그 모임의 상세가 그려지면 제목으로 포커스 이동
  // (URL 갱신이 늦게 반영될 수 있어, 이전 모임의 제목에 포커스하지 않도록 id 를 확인)
  const focusDetailHeading = () => {
    const heading = detailRef.current?.querySelector<HTMLElement>('[data-detail-heading]')
    if (!heading) return
    if (window.matchMedia('(max-width: 959px)').matches) {
      detailRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' })
    }
    heading.focus()
  }
  useEffect(() => {
    if (state.status !== 'ready' || state.data.userId !== userId || !focusTarget.current || paramId !== focusTarget.current) return
    focusTarget.current = null
    if ([...state.data.hosted, ...state.data.joined].some((meeting) => meeting.id === paramId)) focusDetailHeading()
  }, [paramId, state, userId])

  useEffect(() => {
    const target = cancelledFocus.current
    if (!target || state.status !== 'ready' || state.requestKey !== requestKey || state.data.userId !== target.userId) return
    cancelledFocus.current = null
    if (paramId && paramId !== target.meetingId) return
    const status = state.data.myStatus[target.meetingId]
    if (status && status !== 'CANCELLED') return
    // Both production and mock currently omit cancelled applications from listMine.
    // Remove that stale selection from the URL and return focus to the remaining list;
    // don't pretend another room's detail is the cancelled one.
    if (!status && paramId === target.meetingId) setSearchParams({}, { replace: true })
    const active = document.activeElement
    if (active === document.body || detailRef.current?.contains(active)) {
      const heading = status === 'CANCELLED' ? detailRef.current?.querySelector<HTMLElement>('[data-detail-heading]') : null
      if (heading) heading.focus()
      else document.getElementById('rooms-title')?.focus()
    }
  }, [state, requestKey, paramId, setSearchParams])
  useEffect(() => markDemoRead(paramId), [paramId]) // DEMO-DUMMY

  /** 화면을 비우지 않고 조용히 다시 불러오기 */
  const reload = () => setReloadKey((n) => n + 1)
  const retry = () => {
    setState({ status: 'loading' })
    reload()
  }

  if (!userLoading && !user) {
    const back = paramId ? `/matches?meeting=${encodeURIComponent(paramId)}` : '/matches'
    return (
      <div className={styles.page}>
        <PageHeader />
        <Card padding="lg" className={styles.surface}>
          <EmptyState
            title="로그인하면 내 모임을 볼 수 있어요"
            description="참여 신청한 모임과 내가 만든 모임, 모임 채팅을 한곳에서 확인해요."
            action={<ButtonLink to={`/profile?redirect=${encodeURIComponent(back)}`}>로그인하기</ButtonLink>}
          />
        </Card>
      </div>
    )
  }

  const data = state.status === 'ready' && state.data.userId === userId ? state.data : null

  if (state.status === 'error' && state.userId === userId) {
    return (
      <div className={styles.page}>
        <PageHeader />
        <Card padding="lg" className={`${styles.surface} ${styles.errorCard}`}>
          <p role="alert">{state.message}</p>
          <Button variant="secondary" onClick={retry}>
            다시 시도
          </Button>
        </Card>
      </div>
    )
  }

  if (!data || !user) {
    return (
      <div className={styles.page}>
        <PageHeader />
        <div className={styles.layout} aria-busy="true">
          <span className="visually-hidden">내 모임을 불러오는 중</span>
          <Card padding="md" className={`${styles.surface} ${styles.skeletonCard}`}>
            <Skeleton shape="rect" height={52} />
            <Skeleton shape="rect" height={72} />
            <Skeleton shape="rect" height={72} />
          </Card>
          <Card padding="md" className={`${styles.surface} ${styles.skeletonCard}`}>
            <Skeleton width="40%" height={24} />
            <Skeleton shape="rect" height={240} />
            <Skeleton shape="rect" height={44} />
          </Card>
        </div>
      </div>
    )
  }

  const refreshing = state.status === 'ready' && state.requestKey !== requestKey
  const autoTab: TabId = paramId && data.hosted.some((m) => m.id === paramId) ? 'hosted' : 'joined'
  const tab = tabChoice ?? autoTab
  // 참여한 모임 중 지난 모임에서 참여를 취소한 것은 목록에서 숨김
  const visibleJoined = data.joined.filter(
    (m) => !(data.myStatus[m.id] === 'CANCELLED' && Date.parse(m.meetAt) < data.loadedAt),
  )
  const meetings = tab === 'joined' ? visibleJoined : data.hosted
  // 유효한 ?meeting= (사용자가 고른 모임 포함)이 우선, 없을 때만 기본 선택
  const selected = meetings.find((m) => m.id === paramId) ?? defaultMeeting(meetings, data.loadedAt)
  // 지난 모임은 참여 취소를 받지 않습니다 (취소 버튼 대신 안내 문구)
  const selectedPast = selected ? Date.parse(selected.meetAt) < data.loadedAt : false

  const previewOf = (meeting: Meeting, joinedRoom: boolean): string => {
    const status = data.myStatus[meeting.id]
    if (joinedRoom && status === 'CANCELLED') return '참여를 취소한 모임이에요'
    if (joinedRoom && status !== 'CONFIRMED') return '호스트 승인을 기다리고 있어요'
    const loaded = data.lastMessages[meeting.id]
    const live = liveLast.userId === user.id ? liveLast.messages[meeting.id] : undefined
    const liveIsNewer = live && (!loaded || Date.parse(live.createdAt) > Date.parse(loaded.createdAt) ||
      (Date.parse(live.createdAt) === Date.parse(loaded.createdAt) && live.id >= loaded.id))
    const last = liveIsNewer ? live : loaded
    if (!last) return '아직 대화가 없어요'
    return last.senderId === user.id ? `나: ${last.content}` : last.content
  }
  const badgeOf = (meeting: Meeting, joinedRoom: boolean) =>
    joinedRoom ? PARTICIPANT_BADGE[data.myStatus[meeting.id] ?? 'PENDING'] : MEETING_BADGE[meeting.status]

  const items: MeetingListItem[] = sortForList(meetings, data.loadedAt).map(({ meeting, past }) => ({
    meeting,
    past,
    badge: badgeOf(meeting, tab === 'joined'),
    preview: previewOf(meeting, tab === 'joined'),
    unread: past || (tab === 'joined' && data.myStatus[meeting.id] !== 'CONFIRMED') ? 0 : demoUnreadCount(meeting.id, paramId), // DEMO-DUMMY
  }))

  // 달력: 내가 만든 모임 + 취소하지 않은 참여 모임
  const hostedIds = new Set(data.hosted.map((m) => m.id))
  const calendarMeetings: CalendarMeeting[] = [
    ...data.hosted.map((meeting) => ({ meeting, badge: badgeOf(meeting, false) })),
    ...data.joined
      .filter((m) => !hostedIds.has(m.id) && data.myStatus[m.id] !== 'CANCELLED')
      .map((meeting) => ({ meeting, badge: badgeOf(meeting, true) })),
  ]

  const selectMeeting = (meetingId: string) => {
    // 이미 선택된 모임이면 URL 이 그대로라 바로 포커스
    if (meetingId === paramId) {
      focusDetailHeading()
      return
    }
    focusTarget.current = meetingId
    setSearchParams({ meeting: meetingId }, { replace: true })
  }
  // 모바일 "목록으로": 선택한 행으로 포커스 복귀
  const backToList = () => {
    const row = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
    if (row) row.focus()
    else document.getElementById('rooms-title')?.focus()
  }
  // 다가오는 일정에서 고른 모임: 그 모임이 있는 탭으로 바꾸고 대화방을 엶
  const openFromCalendar = (meetingId: string) => {
    setTabChoice(hostedIds.has(meetingId) ? 'hosted' : 'joined')
    if (meetingId === paramId) {
      requestAnimationFrame(focusDetailHeading)
      return
    }
    focusTarget.current = meetingId
    setSearchParams({ meeting: meetingId }, { replace: true })
  }
  const handleCancelled = () => {
    if (selected) cancelledFocus.current = { userId: user.id, meetingId: selected.id }
    reload()
  }
  const changeTab = (next: TabId) => {
    setTabChoice(next)
    if (next !== tab) setSearchParams({}, { replace: true })
  }

  return (
    <div className={styles.page}>
      <PageHeader />
      <div className={styles.layout}>
        <div className={styles.side}>
          <Card as="section" padding="md" className={`${styles.surface} ${styles.listCard}`} aria-labelledby="rooms-title">
            <DemoUnreadNote /* DEMO-DUMMY */ />
            <h2 id="rooms-title" tabIndex={-1} className={styles.cardTitle}>
              내 참여 모임 대화
            </h2>
            <p role="status" className={styles.listStatus}>
              {refreshing ? '최신 모임 목록을 확인하는 중 · 이전 목록 표시'
                : `참여한 모임 ${visibleJoined.length}개 · 내가 만든 모임 ${data.hosted.length}개`}
            </p>
            <div ref={listRef} aria-busy={refreshing || undefined}>
              <SegmentedTabs
                label="내 모임 구분"
                items={TABS}
                value={tab}
                onChange={changeTab}
                renderPanel={(id, active) =>
                  !active ? null : items.length > 0 ? (
                    <MeetingList items={items} selectedId={selected?.id ?? null} onSelect={selectMeeting} />
                  ) : id === 'joined' ? (
                    <EmptyState
                      headingLevel={3}
                      title="아직 참여한 모임이 없어요"
                      description="조건이 맞는 모임을 찾아 함께 식사해요."
                      action={<ButtonLink to="/">모임 둘러보기</ButtonLink>}
                    />
                  ) : (
                    <EmptyState
                      headingLevel={3}
                      title="아직 만든 모임이 없어요"
                      description="먹고 싶은 메뉴로 함께할 사람을 모아 보세요."
                      action={<ButtonLink to="/meetings/new">모임 만들기</ButtonLink>}
                    />
                  )
                }
              />
            </div>
          </Card>
          <Card padding="md" className={styles.surface}>
            <MeetingCalendar meetings={calendarMeetings} now={data.loadedAt} onOpen={openFromCalendar} />
          </Card>
        </div>

        {selected && (
          <div ref={detailRef} className={styles.detail}>
            <div className={styles.backBar}>
              <Button variant="ghost" size="sm" icon={<ChevronLeft size={18} aria-hidden="true" />} onClick={backToList}>
                목록으로
              </Button>
            </div>
            {tab === 'hosted' ? (
              <>
                <Card padding="lg" className={styles.surface}>
                  <ParticipantManager key={selected.id} meeting={selected} onChanged={reload} />
                </Card>
                <Card padding="none" className={`${styles.surface} ${styles.chatCard}`}>
                  <ChatPanel
                    key={selected.id}
                    meeting={selected}
                    userId={user.id}
                    onLatestMessage={onLatestMessage}
                  />
                </Card>
              </>
            ) : data.myStatus[selected.id] === 'CANCELLED' ? (
              <Card
                as="section"
                padding="lg"
                className={`${styles.surface} ${styles.pendingCard}`}
                aria-labelledby="cancelled-title"
                key={`${selected.id}:cancelled`}
              >
                <div className={styles.pendingTop}>
                  <h2 id="cancelled-title" tabIndex={-1} data-detail-heading className={styles.pendingTitle}>
                    {selected.title}
                  </h2>
                  <Badge variant="closed">취소됨</Badge>
                </div>
                <p className={styles.pendingText}>참여를 취소한 모임이에요.</p>
                <p className={styles.pendingHint}>모집 중이면 상세 화면에서 다시 신청할 수 있어요.</p>
              </Card>
            ) : data.myStatus[selected.id] === 'CONFIRMED' ? (
              <Card padding="none" className={`${styles.surface} ${styles.chatCard}`}>
                <ChatPanel key={selected.id} meeting={selected} userId={user.id} onLatestMessage={onLatestMessage} />
                <div className={styles.chatFooter}>
                  {selectedPast ? (
                    <p className={styles.pendingHint}>이미 끝난 모임이라 참여를 취소할 수 없어요.</p>
                  ) : (
                    <CancelJoinButton
                      key={selected.id}
                      meetingId={selected.id}
                      userId={user.id}
                      kind="confirmed"
                      disabled={refreshing}
                      onCancelled={handleCancelled}
                    />
                  )}
                </div>
              </Card>
            ) : (
              <Card
                as="section"
                padding="lg"
                className={`${styles.surface} ${styles.pendingCard}`}
                aria-labelledby="pending-title"
                key={`${selected.id}:pending`}
              >
                <div className={styles.pendingTop}>
                  <h2 id="pending-title" tabIndex={-1} data-detail-heading className={styles.pendingTitle}>
                    {selected.title}
                  </h2>
                  <Badge variant="pending">승인 대기</Badge>
                </div>
                <p className={styles.pendingText}>호스트 승인을 기다리고 있어요.</p>
                <p className={styles.pendingHint}>승인되면 이곳에서 모임 채팅을 시작할 수 있어요.</p>
                <div>
                  {selectedPast ? (
                    <p className={styles.pendingHint}>이미 끝난 모임이라 참여를 취소할 수 없어요.</p>
                  ) : (
                    <CancelJoinButton
                      key={selected.id}
                      meetingId={selected.id}
                      userId={user.id}
                      kind="pending"
                      disabled={refreshing}
                      onCancelled={handleCancelled}
                    />
                  )}
                </div>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
