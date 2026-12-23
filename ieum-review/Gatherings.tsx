import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, Ellipsis, MapPin, MessageSquareText } from 'lucide-react'
import type { Message } from '../src/types/domain'
import type { Meal } from './contracts'
import { readDraft, saveDraft } from './drafts'
import { account, canChat, chat, meetings, openRoom, safety, seats, useReview } from './review'
import { recoverFocus, remember, useAction, useQuery } from './navigation'
import { Changes, Clash, NewsList, Week } from './Agenda'
import { Capacity, Confirm, Empty, Go, Guest, Status, Summary } from './Shared'
import { Cancel } from './Discover'
import { Care, CareDialog, Company } from './Safety'
import s from './Review.module.css'

function Reason() {
  const [text, setText] = useState('')
  return <>
    <label>취소 이유<input name="reason" required maxLength={60} value={text} placeholder="참여자에게 그대로 보여요"
      onChange={e => setText(e.target.value)} /></label>
    <div className={s.wrap}>{['갑자기 일정이 생겼어요', '인원이 모이지 않았어요', '식당 사정이 생겼어요'].map(reason =>
      <button type="button" className={s.chip} key={reason} onClick={() => setText(reason)}>{reason}</button>)}</div>
  </>
}

function HostTools({ meal: m }: { meal: Meal }) {
  const { requests, person } = useReview()
  const { error, run } = useAction()
  const here = requests.filter(p => p.meetingId === m.id)
  const people = here.filter(p => p.status !== 'CANCELLED').length
  const name = (id: string) => person(id)?.nickname + '님'
  const decide = (id: string, status: 'CONFIRMED' | 'CANCELLED', done: string) =>
    run(() => meetings.setParticipantStatus(id, status), done, 'panel-' + m.id)
  return <>
    {here.filter(p => p.status === 'PENDING').map(p => <div key={p.id} className={s.note}>
      <div className={s.row}><strong>{name(p.userId)}의 참여 신청</strong><Care meal={m} id={p.userId} /></div>
      <p>{seats(m) ? '승인하면 채팅에 참여할 수 있어요.' : '정원이 가득 찼어요.'}</p>
      <Confirm label="거절" action="거절 확인" question={name(p.userId) + '의 신청을 거절할까요?'}
        onConfirm={() => decide(p.id, 'CANCELLED', name(p.userId) + '의 신청을 거절했어요.')}>
        <button className={s.primary} disabled={!seats(m)}
          onClick={() => decide(p.id, 'CONFIRMED', name(p.userId) + '의 참여를 승인했어요.')}>승인</button>
      </Confirm>
    </div>)}
    {!here.some(p => p.status === 'PENDING') && <p>승인 대기 중인 신청이 없어요.</p>}
    {here.filter(p => p.status === 'CONFIRMED').map(p => <div key={p.id} className={s.diner}>
      <span>{person(p.userId)?.nickname} · 참여 확정</span>
      <Care meal={m} id={p.userId} />
      <Confirm small label="내보내기" about={name(p.userId)} action="내보내기 확인"
        question={name(p.userId) + '을 모임에서 내보낼까요? 채팅방에서도 나가고 자리가 다시 열려요.'}
        onConfirm={() => decide(p.id, 'CANCELLED', name(p.userId) + '을 모임에서 내보냈어요.')} />
    </div>)}
    {here.filter(p => p.ended).map(p => <div key={p.id} className={s.diner}>
      <small>{person(p.userId)?.nickname} · {p.ended === 'declined' ? '신청 거절' : '내보냄'}</small><Care meal={m} id={p.userId} /></div>)}
    <Confirm label="모임 취소" action="모임 취소하기" fields={people > 0 && <Reason />}
      question={people ? '모임을 취소할까요? 신청자와 참여자 ' + people + '명에게 이유를 알려요. 되돌릴 수 없어요.' : '모임을 취소할까요? 모집이 바로 끝나고 되돌릴 수 없어요.'}
      onConfirm={values => run(() => meetings.cancel(m.id, String(values.get('reason') ?? '')),
        people ? '모임을 취소하고 ' + people + '명에게 알렸어요.' : '모임을 취소했어요.', 'panel-' + m.id)}>
      <Go to={'/create?edit=' + m.id} id={'edit-' + m.id} className={s.secondary}>모집글 수정</Go>
    </Confirm>
    {error && <p role="alert">{error}</p>}
  </>
}

function Manage({ meal: m }: { meal: Meal }) {
  const { user, mine, unread } = useReview()
  const host = m.hostId === user
  const request = mine(m.id)
  const closed = m.status === 'CLOSED'
  const fresh = unread(m)
  return <section className={s.panel} data-meeting={m.id} id={'panel-' + m.id} tabIndex={-1} aria-label={m.title}>
    <Summary meal={m}><Status meal={m} /></Summary>
    {!host && !request?.ended && <Changes meal={m} />}
    {!closed && !request?.ended && <Clash at={Date.parse(m.meetAt)} except={m.id} />}
    {m.cancelReason && <p>취소 이유 · {m.cancelReason}</p>}
    {request?.ended && !closed && <p>{request.ended === 'declined' ? '호스트가 신청을 거절했어요.' : '호스트가 참여를 해제했어요.'} 다른 모임을 찾아보세요.</p>}
    <div className={s.line}><Capacity meal={m} />
      <Go to={'/meetings/' + m.id} id={'detail-' + m.id}>상세 보기<ChevronRight /></Go>
    </div>
    {host && !closed && <HostTools meal={m} />}
    {canChat(m) && <Go to={'/chat/' + m.id} id={'talk-' + m.id} className={closed ? s.secondary : s.primary}>
      <MessageSquareText />{closed ? '지난 대화 보기' : '채팅방 열기'}{fresh > 0 && <b className={s.fresh}>새 메시지 {fresh}</b>}
    </Go>}
    {canChat(m) && (closed || !host) && <Company meal={m} />}
    {!host && request?.status === 'PENDING' && !closed && <p>호스트가 승인하면 채팅방이 열려요.</p>}
    {!host && !request?.ended && <Cancel meal={m} />}
  </section>
}

export function Matches() {
  const { meals, user, mine, requests } = useReview()
  const { get, change } = useQuery()
  const loc = useLocation()
  const navigate = useNavigate()
  const jump = useRef('')
  const hosting = meals.filter(m => m.hostId === user)
  const joined = meals.filter(m => mine(m.id) && (mine(m.id)?.status !== 'CANCELLED' || mine(m.id)?.ended))
  // Start where something needs an answer. Decided once, so the tab never moves while someone is working.
  const [first] = useState(() => hosting.some(m => m.status !== 'CLOSED' && requests.some(p => p.meetingId === m.id && p.status === 'PENDING'))
    || (hosting.length > 0 && !joined.length) ? 'host' : 'guest')
  const picked = meals.find(m => m.id === get('selected'))
  const hosted = (get('tab') || (picked ? (picked.hostId === user ? 'host' : 'guest') : first)) === 'host'
  useEffect(() => {
    const panel = jump.current && document.getElementById('panel-' + jump.current)
    if (!panel) return
    jump.current = ''
    panel.scrollIntoView({ block: 'start' })
    panel.focus({ preventScroll: true })
  }, [loc])
  if (!user) return <><h1>내 모임</h1><Guest /></>
  function open(m: Meal) {
    jump.current = m.id
    change({ tab: m.hostId === user ? 'host' : 'guest', selected: m.id })
  }
  function talk(m: Meal) {
    remember(loc, 'talk-' + m.id)
    navigate('/chat/' + m.id, { state: { parent: loc.pathname } })
  }
  const list = hosted ? hosting : joined
  const over = (m: Meal) => m.status === 'CLOSED' || !!mine(m.id)?.ended
  const lift = (items: Meal[]) => [...items.filter(m => m === picked), ...items.filter(m => m !== picked)]
  const past = lift(list.filter(over))
  return <>
    <div className={s.row}><h1>내 모임</h1><span className={s.badge}>{(hosted ? '호스트' : '참여자') + (account ? '' : ' 체험')}</span></div>
    <NewsList onOpen={open} onChat={talk} />
    <div className={s.matches}>
      <div className={s.stack}>
        <Week onOpen={open} />
        <p className={s.note}>{!account && '오른쪽 위 체험 모드에서 계정을 바꿀 수 있어요. '}호스트는 만든 모임에서 신청을 확인해 주세요.</p>
      </div>
      <div className={s.stack}>
        <div className={s.segment}>
          <button aria-pressed={!hosted} onClick={() => change({ tab: 'guest', selected: '' })}>신청한 모임</button>
          <button aria-pressed={hosted} onClick={() => change({ tab: 'host', selected: '' })}>만든 모임</button>
        </div>
        {lift(list.filter(m => !over(m))).map(m => <Manage meal={m} key={m.id} />)}
        {!list.length && <Empty title="아직 모임이 없어요"><Go className={s.primary} to={hosted ? '/create' : '/explore'}>
          {hosted ? '모임 만들기' : '모임 찾기'}</Go></Empty>}
        {past.length > 0 && <h2 className={s.past}>지난 내역</h2>}
        {past.map(m => <Manage meal={m} key={m.id} />)}
      </div>
    </div>
  </>
}

export function Chat() {
  const { id } = useParams()
  const { meals } = useReview()
  const m = meals.find(m => m.id === id)
  if (!m || !canChat(m)) return <Empty title="확정된 참여자와 호스트만 채팅할 수 있어요">
    <Go to="/matches" className={s.primary}>내 모임 보기</Go>
  </Empty>
  return <Conversation meal={m} key={m.id} />
}

function Conversation({ meal: m }: { meal: Meal }) {
  const { user, messages, person, rooms } = useReview()
  const [attempt, setAttempt] = useState(0)
  const [about, setAbout] = useState<Message>()
  const rows = messages(m.id)
  const draftKey = 'chat/' + user + '/' + m.id
  const [text, setText] = useState(() => readDraft<string>(draftKey) ?? '')
  const composing = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const { run, error } = useAction()
  function write(value: string) {
    setText(value)
    saveDraft(draftKey, value)
  }
  // Add the reply to whatever is already typed, within the same limit as the field.
  function insert(reply: string) {
    const next = (text.trim() ? text.trimEnd() + ' ' : '') + reply
    if (next.length <= 500) write(next)
    input.current?.focus()
  }
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [rows.length])
  useEffect(() => openRoom(m.id), [m.id, attempt])
  useEffect(() => { chat.markRead(m.id, user).catch(() => { /* The badge stays until the next visit. */ }) }, [m.id, user, rows.length])
  return <div className={s.room}>
    <div className={s.note}><MapPin />{m.location} · {m.confirmedCount + 1}명 확정</div>
    <div ref={log} className={s.log} role="log" aria-label={account ? '대화' : '시연용 대화'} tabIndex={0}>
      {!account && <small>이 탭에서만 볼 수 있는 체험용 대화예요.</small>}
      {rows.map(row => <div key={row.id} data-self={user === row.senderId}>
        {user !== row.senderId && <small>{person(row.senderId)?.nickname}{m.hostId === row.senderId && ' · 호스트'}</small>}
        <div><span>{row.content}</span><time dateTime={row.createdAt}>
          {new Date(row.createdAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}
        </time>{safety && user !== row.senderId && <button type="button" className={s.care} aria-label={person(row.senderId)?.nickname + '님의 메시지 신고·차단'}
          onClick={() => setAbout(row)}><Ellipsis /></button>}</div>
      </div>)}
    </div>
    {about && <CareDialog meal={m} id={about.senderId} messageId={about.id} onClose={() => setAbout(undefined)} />}
    {rooms[m.id] === 'closed' && <div className={s.problem} role="alert">대화 연결이 끊겼어요.
      <button type="button" className={s.small} onClick={() => { setAttempt(attempt + 1); recoverFocus() }}>다시 연결</button></div>}
    {m.status === 'CLOSED' ? <p>{m.cancelReason != null ? '취소된 모임이라' : '모임이 종료되어'} 대화만 볼 수 있어요.</p> :
      <form className={s.composer} onSubmit={e => {
        e.preventDefault()
        if (!text.trim() || composing.current) return
        run(async () => {
          await chat.sendMessage(m.id, user, text)
          write('')
          input.current?.focus()
        })
      }}>
        <div className={s.wrap}>{['안녕하세요!', '먼저 도착했어요'].map(reply =>
          <button type="button" className={s.chip} key={reply}
            onClick={() => insert(reply)}>{reply}</button>)}</div>
        <div className={s.inline}>
          <input value={text} ref={input} maxLength={500} name="message" autoComplete="off" aria-label="메시지 입력" placeholder="메시지 입력"
            onChange={e => write(e.target.value)}
            onCompositionStart={() => { composing.current = true }} onCompositionEnd={() => { composing.current = false }}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229 || composing.current)) e.preventDefault()
            }} />
          <button type="submit" className={s.primary} disabled={!text.trim()}>보내기</button>
        </div>
        {error && <p role="alert">{error}</p>}
      </form>}
  </div>
}
