import { useRef, useState, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Bookmark, Check, ChevronRight, MapPin, UserRound, X } from 'lucide-react'
import { BRAND_ARTWORK, CATEGORY_ARTWORK } from '../src/components/ui/artworkSources'
import type { Meal } from './contracts'
import { price, whenText } from './schedule'
import { account, bookmarks, resetDemo, seats, switchUser, useReview } from './review'
import { recoverFocus, remember, useMessage } from './navigation'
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
export function Confirm({ label, question, action, onConfirm, children, fields, small, about }: {
  label: string; question: string; action: string; onConfirm: (values: FormData) => void
  children?: ReactNode; fields?: ReactNode; small?: boolean; about?: string
}) {
  const [open, setOpen] = useState<boolean>()
  if (open) return <form className={s.confirm} onSubmit={e => { e.preventDefault(); onConfirm(new FormData(e.currentTarget)) }}>
    <p role="alert">{question}</p>
    {fields}
    <div className={s.pair}>
      <button type="button" autoFocus className={s.secondary} onClick={() => setOpen(false)}>돌아가기</button>
      <button type="submit" className={s.primary}>{action}</button>
    </div>
  </form>
  const trigger = <button type="button" autoFocus={open === false} className={small ? s.small : s.secondary}
    aria-label={about && about + ' ' + label} onClick={() => setOpen(true)}>{label}</button>
  return children ? <div className={s.pair}>{trigger}{children}</div> : trigger
}

/** The way to log in, and to the own profile. In the demo it chooses a pretend person instead. */
export function Identity({ login = false }: { login?: boolean }) {
  const { user, person } = useReview()
  const { pathname } = useLocation()
  if (!account) return <Pretend login={login} />
  if (pathname === '/login') return null
  return user ? <Go to="/profile" id="me" className={s.mode} label={person(user)?.nickname + ' · 내 프로필'}><UserRound />{person(user)?.nickname}</Go>
    : <Go to="/login" id={login ? 'login' : 'enter'} className={login ? s.primary : s.mode}>{!login && <UserRound />}로그인</Go>
}

function Pretend({ login }: { login: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [visit, setVisit] = useState(0)
  const navigate = useNavigate()
  const say = useMessage()
  const { user, profiles, person } = useReview()
  const name = person(user)?.nickname ?? '손님'
  function choose(id: string) {
    dialog.current?.close()
    say('')
    switchUser(id)
    recoverFocus()
  }
  function restart() {
    dialog.current?.close()
    say('')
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
      <p>가상 인물로 참여와 승인을 체험해 보세요. 저장한 모임은 계정마다 따로 보관돼요.</p>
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
  if (account || meals.some(m => m.status !== 'CLOSED')) return null
  return <Empty title="체험 모임의 날짜가 모두 지났어요">
    <p>새 날짜로 다시 시작할 수 있어요. 지금까지의 체험 기록은 지워져요.</p>
    <button className={s.primary} onClick={() => { resetDemo(); recoverFocus() }}>새 날짜로 다시 시작</button>
  </Empty>
}

export function Guest() {
  return <Empty title="함께할 사람을 만나 보세요">
    <p>{account ? '로그인하면 모임에 참여하고 직접 만들 수 있어요.' : '체험 모드에서는 실제 계정이 필요 없어요.'}</p><Identity login />
  </Empty>
}

export function When({ meal }: { meal: Meal }) { return <time dateTime={meal.meetAt}>{whenText(meal.meetAt)}</time> }

export function Status({ meal, personal = true }: { meal: Meal; personal?: boolean }) {
  const { user, mine } = useReview()
  const request = mine(meal.id)
  let text = { OPEN: '모집 중', FULL: '정원 마감', CLOSED: '모집 종료' }[meal.status]
  if (personal && meal.status !== 'CLOSED') {
    if (user === meal.hostId) text = '내가 만든 모임'
    if (request?.status === 'PENDING') text = '승인 대기'
    if (request?.status === 'CONFIRMED') text = '참여 확정'
    if (request?.ended) text = request.ended === 'declined' ? '신청 거절' : '참여 해제'
  }
  if (meal.cancelReason != null) text = '모임 취소'
  return <span className={s.badge} data-tone={['승인 대기', '정원 마감'].includes(text) ? 'wait'
    : ['모집 종료', '신청 거절', '참여 해제', '모임 취소'].includes(text) ? 'off' : 'open'}>{text}</span>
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
  const { saved, user } = useReview()
  const say = useMessage()
  const marked = saved.includes(meal.id)
  function toggle() {
    bookmarks.set(user, meal.id, !marked).then(() => recoverFocus(), () => say('저장하지 못했어요. 다시 시도해 주세요.', 'error'))
  }
  return <button className={inline ? s.inlineSave : s.save} aria-pressed={marked}
    aria-label={meal.title + (marked ? ' 저장 해제' : ' 저장')} onClick={toggle}>
    <span><Bookmark fill={marked ? 'currentColor' : 'none'} /></span>{inline && (marked ? '저장됨' : '저장')}
  </button>
}

export function SavedLink() {
  const { saved, meals } = useReview()
  const count = meals.filter(m => saved.includes(m.id)).length
  return <Go to="/saved" id="saved-link" className={s.small}><Bookmark />저장한 모임 <b className={s.counter}>{count}</b></Go>
}

export function MealGrid({ list }: { list: Meal[] }) {
  return <div className={s.grid}>{list.map(m => <article key={m.id} className={s.card}>
    <Go to={'/meetings/' + m.id} id={'meal-' + m.id} className={s.cardLink}>
      <img src={CATEGORY_ARTWORK[m.menuCategory]} alt="" />
      <div className={s.cardCopy}>
        <h3>{m.title}</h3>
        <p><When meal={m} /> · {m.area}</p>
        <div className={s.row}><strong>{m.estimatedCost != null && '1인 약 '}{price(m.estimatedCost)}</strong><Status meal={m} /></div>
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
