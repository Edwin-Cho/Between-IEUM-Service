import { useLayoutEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ChevronRight, MapPin, MessageSquareText } from 'lucide-react'
import { readDraft, saveDraft } from './drafts'
import { dateInput, type Meal } from './fixtures'
import { canChat, chat, meetings, seats, useReview } from './review'
import { useAction, useQuery } from './navigation'
import { Capacity, Confirm, Empty, Go, Guest, Status, Summary } from './Shared'
import { Cancel } from './Discover'
import s from './Review.module.css'

function Manage({ meal: m }: { meal: Meal }) {
  const { user, requests, person, mine } = useReview()
  const { error, run } = useAction()
  const host = m.hostId === user
  const pending = requests.filter(p => p.meetingId === m.id && p.status === 'PENDING')
  const closed = m.status === 'CLOSED'
  const decide = (id: string, status: 'CONFIRMED' | 'CANCELLED', done: string) =>
    run(() => meetings.setParticipantStatus(id, status), done, 'panel-' + m.id)
  return <section className={s.panel} data-meeting={m.id} id={'panel-' + m.id} tabIndex={-1} aria-label={m.title}>
    <Summary meal={m}><Status meal={m} /></Summary>
    <div className={s.line}><Capacity meal={m} />
      <Go to={'/meetings/' + m.id} id={'detail-' + m.id}>상세 보기<ChevronRight /></Go>
    </div>
    {host && !closed && <>
      {pending.map(p => {
        const name = person(p.userId)?.nickname + '님'
        return <div key={p.id} className={s.note}>
          <strong>{name}의 참여 신청</strong>
          <p>{seats(m) ? '승인하면 채팅에 참여할 수 있어요.' : '정원이 가득 찼어요.'}</p>
          <Confirm label="거절" action="거절 확인" question={name + '의 신청을 거절할까요?'}
            onConfirm={() => decide(p.id, 'CANCELLED', name + '의 신청을 거절했어요.')}>
            <button className={s.primary} disabled={!seats(m)}
              onClick={() => decide(p.id, 'CONFIRMED', name + '의 참여를 승인했어요.')}>승인</button>
          </Confirm>
        </div>
      })}
      {!pending.length && <p>승인 대기 중인 신청이 없어요.</p>}
      {requests.filter(p => p.meetingId === m.id && (p.denied || p.status === 'CONFIRMED')).map(p =>
        <small key={p.id}>{person(p.userId)?.nickname} · {p.denied ? '신청 거절' : '참여 확정'}</small>)}
      <Go to={'/create?edit=' + m.id} id={'edit-' + m.id} className={s.secondary}>모집글 수정</Go>
    </>}
    {canChat(m) && <Go to={'/chat/' + m.id} id={'talk-' + m.id} className={s.primary}>
      <MessageSquareText />{closed ? '지난 대화 보기' : '채팅방 열기'}
    </Go>}
    {!host && mine(m.id)?.status === 'PENDING' && !closed && <p>호스트가 승인하면 채팅방이 열려요.</p>}
    {!host && !mine(m.id)?.denied && <Cancel meal={m} />}
    {error && <p role="alert">{error}</p>}
  </section>
}

function Week({ date, list }: { date: string; list: Meal[] }) {
  const start = new Date(date)
  const weekday = (start.getDay() + 6) % 7
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i - weekday)
    return d
  })
  return <section className={s.panel}>
    <div className={s.row}><h2>{start.getMonth() + 1}월 모임 일정</h2><small>선택한 주</small></div>
    <div className={s.week}>{days.map((d, i) => <div key={i}>
      <small>{'월화수목금토일'[i]}</small>
      <b data-today={i === weekday}>{d.getDate()}</b>
      {list.some(m => dateInput(new Date(m.meetAt)) === dateInput(d)) && <i role="img" aria-label="모임 있음" />}
    </div>)}</div>
    <small>{start.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })}</small>
  </section>
}

export function Matches() {
  const { meals, user, mine } = useReview()
  const { get, change } = useQuery()
  if (!user) return <><h1>내 모임</h1><Guest /></>
  const hosted = get('tab') === 'host'
  const list = meals.filter(m => hosted ? m.hostId === user : mine(m.id) &&
    (mine(m.id)?.status !== 'CANCELLED' || mine(m.id)?.denied))
  const selected = list.find(m => m.id === get('selected'))
  const ordered = selected ? [selected, ...list.filter(m => m !== selected)] : list
  return <>
    <div className={s.row}><h1>내 모임</h1><span className={s.badge}>{hosted ? '호스트 체험' : '참여자 체험'}</span></div>
    <div className={s.matches}>
      <div className={s.stack}>
        <Week date={ordered[0]?.meetAt ?? new Date().toISOString()} list={list} />
        <p className={s.note}>오른쪽 위 체험 모드에서 계정을 바꿀 수 있어요. 호스트는 만든 모임에서 신청을 확인해 주세요.</p>
      </div>
      <div className={s.stack}>
        <div className={s.segment}>
          <button aria-pressed={!hosted} onClick={() => change({ tab: '', selected: '' })}>신청한 모임</button>
          <button aria-pressed={hosted} onClick={() => change({ tab: 'host', selected: '' })}>만든 모임</button>
        </div>
        {ordered.length ? ordered.map(m => <Manage meal={m} key={m.id} />) :
          <Empty title="아직 모임이 없어요"><Go className={s.primary} to={hosted ? '/create' : '/explore'}>
            {hosted ? '모임 만들기' : '모임 찾기'}</Go></Empty>}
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
  const { user, messages, person } = useReview()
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
  return <div className={s.room}>
    <div className={s.note}><MapPin />{m.location} · {m.confirmedCount + 1}명 확정</div>
    <div ref={log} className={s.log} role="log" aria-label="시연용 대화" tabIndex={0}>
      <small>이 탭에서만 볼 수 있는 체험용 대화예요.</small>
      {rows.map(row => <div key={row.id} data-self={user === row.senderId}>
        {user !== row.senderId && <small>{person(row.senderId)?.nickname}{m.hostId === row.senderId && ' · 호스트'}</small>}
        <div><span>{row.content}</span><time dateTime={row.createdAt}>
          {new Date(row.createdAt).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' })}
        </time></div>
      </div>)}
    </div>
    {m.status === 'CLOSED' ? <p>모임이 종료되어 대화만 볼 수 있어요.</p> :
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
