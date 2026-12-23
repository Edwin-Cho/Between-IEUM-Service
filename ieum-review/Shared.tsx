import { useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bookmark, Check, ChevronRight, MapPin, X } from 'lucide-react'
import { BRAND_ARTWORK, CATEGORY_ARTWORK } from '../src/components/ui/artworkSources'
import { dateInput, day, type Meal } from './fixtures'
import { bookmark, cost, resetDemo, seats, switchUser, useReview } from './review'
import { recoverFocus, remember } from './navigation'
import s from './Review.module.css'

export function Go({ to, children, className, id, active, label }: {
  to: string; children: ReactNode; className?: string; id?: string; active?: boolean; label?: string
}) {
  const loc = useLocation()
  const focus = id || 'go-' + to
  return <Link id={focus} className={className} aria-label={label} aria-current={active ? 'page' : undefined}
    to={to} state={{ parent: loc.pathname }} onClick={() => remember(loc, focus)}>
    {children}
  </Link>
}

// Ask in place before an action that cannot be undone. Focus starts on the safe choice.
export function Confirm({ label, question, action, onConfirm, children }: {
  label: string; question: string; action: string; onConfirm: () => void; children?: ReactNode
}) {
  const [open, setOpen] = useState<boolean>()
  if (open) return <div className={s.confirm}>
    <p role="alert">{question}</p>
    <div className={s.pair}>
      <button type="button" autoFocus className={s.secondary} onClick={() => setOpen(false)}>돌아가기</button>
      <button type="button" className={s.primary} onClick={onConfirm}>{action}</button>
    </div>
  </div>
  const trigger = <button type="button" autoFocus={open === false} className={s.secondary} onClick={() => setOpen(true)}>{label}</button>
  return children ? <div className={s.pair}>{trigger}{children}</div> : trigger
}

export function Identity({ login = false }: { login?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [visit, setVisit] = useState(0)
  const navigate = useNavigate()
  const { user, profiles, person } = useReview()
  const name = person(user)?.nickname ?? '손님'
  function choose(id: string) {
    dialog.current?.close()
    switchUser(id)
    recoverFocus()
  }
  function restart() {
    dialog.current?.close()
    resetDemo()
    navigate('/')
  }
  return <>
    <button type="button" className={login ? s.primary : s.mode}
      aria-label={login ? undefined : name + ' · 체험 모드, 계정 전환'} onClick={() => dialog.current?.showModal()}>
      {login ? '체험 로그인' : <><MapPin />{name} · 체험 모드</>}
    </button>
    <dialog ref={dialog} className={s.dialog} aria-label="체험 계정 선택" onClose={() => setVisit(visit + 1)}>
      <div className={s.row}><h2>체험 계정 선택</h2>
        <button aria-label="닫기" onClick={() => dialog.current?.close()}><X /></button></div>
      <p>가상 인물로 참여와 승인을 체험해 보세요. {user ? '계정을 바꾸면 저장한 모임이 비워져요.' : '지금 저장한 모임은 로그인해도 그대로예요.'}</p>
      {profiles.map((p, i) => <button className={s.line} key={p.id} onClick={() => choose(p.id)}>
        {p.nickname} · {['참여자', '삼겹살 호스트', '닭갈비 호스트', '보쌈 호스트'][i]}
        {user === p.id ? <Check /> : <ChevronRight />}
      </button>)}
      {user && <button className={s.line} onClick={() => choose('')}>체험 로그아웃<ChevronRight /></button>}
      <div className={s.restart}><Confirm key={visit} label="체험 처음부터 다시 시작" action="다시 시작" onConfirm={restart}
        question="만든 모임, 신청, 대화, 작성 중인 글과 저장한 모임이 처음 상태로 돌아가요." /></div>
    </dialog>
  </>
}

export function Empty({ title, children }: { title: string; children: ReactNode }) {
  return <section className={s.empty}>
    <img src={BRAND_ARTWORK.empty.src} alt="" width="86" height="86" />
    <h2>{title}</h2>{children}
  </section>
}

// Sample meals have real dates, so a tab left open for days runs out of them.
export function Expired() {
  const { meals } = useReview()
  if (meals.some(m => m.status !== 'CLOSED')) return null
  return <Empty title="체험 모임의 날짜가 모두 지났어요">
    <p>새 날짜로 다시 시작할 수 있어요. 지금까지의 체험 기록은 지워져요.</p>
    <button className={s.primary} onClick={() => { resetDemo(); recoverFocus() }}>새 날짜로 다시 시작</button>
  </Empty>
}

export function Guest() {
  return <Empty title="함께할 사람을 만나 보세요">
    <p>체험 모드에서는 실제 계정이 필요 없어요.</p><Identity login />
  </Empty>
}

export function When({ meal }: { meal: Meal }) {
  const date = new Date(meal.meetAt)
  const offset = [day(0), day(1), day(2)].indexOf(dateInput(date))
  const daytime = ['오늘', '내일', '모레'][offset] ?? date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
  const hours = date.getHours()
  return <time dateTime={meal.meetAt}>{daytime} {hours < 12 ? '오전' : '오후'} {hours % 12 || 12}시{date.getMinutes() ? ' ' + date.getMinutes() + '분' : ''}</time>
}

export function Status({ meal, personal = true }: { meal: Meal; personal?: boolean }) {
  const { user, mine } = useReview()
  const request = mine(meal.id)
  let text = { OPEN: '모집 중', FULL: '정원 마감', CLOSED: '모집 종료' }[meal.status]
  if (personal && meal.status !== 'CLOSED') {
    if (user === meal.hostId) text = '내가 만든 모임'
    if (request?.status === 'PENDING') text = '승인 대기'
    if (request?.status === 'CONFIRMED') text = '참여 확정'
    if (request?.denied) text = '신청 거절'
  }
  return <span className={s.badge} data-tone={['승인 대기', '정원 마감'].includes(text) ? 'wait'
    : ['모집 종료', '신청 거절'].includes(text) ? 'off' : 'open'}>{text}</span>
}

export function Capacity({ meal: m, available = false }: { meal: Meal; available?: boolean }) {
  return <div className={s.seats}>
    <span aria-hidden="true">{Array.from({ length: m.maxParticipants }, (_, i) =>
      <i key={i} data-taken={i <= m.confirmedCount} />)}</span>
    {m.confirmedCount + 1}/{m.maxParticipants}명 확정
    {available && m.status === 'OPEN' && <em>{seats(m)}자리 남음</em>}
  </div>
}

export function Save({ meal, inline = false }: { meal: Meal; inline?: boolean }) {
  const { saved } = useReview()
  const marked = saved.includes(meal.id)
  return <button className={inline ? s.inlineSave : s.save} aria-pressed={marked}
    aria-label={meal.title + (marked ? ' 저장 해제' : ' 저장')} onClick={() => { bookmark(meal.id); recoverFocus() }}>
    <span><Bookmark fill={marked ? 'currentColor' : 'none'} /></span>{inline && (marked ? '저장됨' : '저장')}
  </button>
}

export function SavedLink() {
  const { saved } = useReview()
  return <Go to="/saved" id="saved-link" className={s.small}><Bookmark />저장한 모임 <b className={s.counter}>{saved.length}</b></Go>
}

export function MealGrid({ list }: { list: Meal[] }) {
  return <div className={s.grid}>{list.map(m => <article key={m.id} className={s.card}>
    <Go to={'/meetings/' + m.id} id={'meal-' + m.id} className={s.cardLink}>
      <img src={CATEGORY_ARTWORK[m.menuCategory]} alt="" />
      <div className={s.cardCopy}>
        <h3>{m.title}</h3>
        <p><When meal={m} /> · {m.area}</p>
        <div className={s.row}><strong>{m.estimatedCost != null && '1인 약 '}{cost(m)}</strong><Status meal={m} /></div>
        <Capacity meal={m} available />
      </div>
    </Go>
    <Save meal={m} />
  </article>)}</div>
}

export function Summary({ meal, children }: { meal: Meal; children: ReactNode }) {
  return <div className={s.summary}>
    <img src={CATEGORY_ARTWORK[meal.menuCategory]} alt="" />
    <div>{children}<h3>{meal.title}</h3><p><When meal={meal} /> · {meal.area}</p></div>
  </div>
}
