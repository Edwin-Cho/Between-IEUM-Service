import { useState } from 'react'
import { Bell, CalendarClock, ChevronLeft, ChevronRight } from 'lucide-react'
import { validDateKey } from '../src/features/discovery/format'
import type { Meal, Terms } from './contracts'
import { dateInput, day } from './fixtures'
import { chat, notices as noticeStore, useReview } from './review'
import { keys, labels, useNews, type News } from './news'
import { clashes, outdated, price, whenText } from './schedule'
import { useAction, useQuery } from './navigation'
import { Status } from './Shared'
import s from './Review.module.css'

const SHORT = 3
export function NewsList({ onOpen, onChat }: { onOpen: (m: Meal) => void; onChat: (m: Meal) => void }) {
  const { user } = useReview()
  const { run } = useAction()
  const [all, setAll] = useState(false)
  const news = useNews()
  const readable = news.filter(item => item.kind !== 'request')
  if (!news.length) return null
  async function read(items: News[]) {
    await noticeStore.markRead(user, items.flatMap(item => item.notice ?? []))
    for (const item of items) if (item.kind === 'chat') await chat.markRead(item.meal.id, user)
  }
  return <section className={s.panel + ' ' + s.news} aria-labelledby="news">
    <div className={s.row}>
      <h2 id="news" className={s.inline}><Bell />새 소식 {news.length}</h2>
      {readable.length > 0 && <button type="button" className={s.small} onClick={() => run(() => read(readable), '새 소식을 모두 읽었어요.')}>모두 읽음</button>}
    </div>
    {news.slice(0, all ? news.length : SHORT).map(item => <button type="button" key={item.key} className={s.line} data-news={item.kind}
      onClick={() => item.kind === 'chat' ? onChat(item.meal) : run(async () => { onOpen(item.meal); await read([item]) }, '', 'panel-' + item.meal.id)}>
      <span><strong>{item.text}</strong><small>{item.meal.title}</small></span><ChevronRight />
    </button>)}
    {news.length > SHORT && <button type="button" className={s.small} aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? '접기' : news.length - SHORT + '개 더 보기'}</button>}
  </section>
}

function shift(date: string, days: number) {
  const next = new Date(date + 'T00:00')
  next.setDate(next.getDate() + days)
  return dateInput(next)
}

/** One week at a time. The chosen day stays in the URL, so Back returns to it. */
export function Week({ onOpen }: { onOpen: (m: Meal) => void }) {
  const { agenda } = useReview()
  const { get, change } = useQuery()
  const today = day(0)
  const next = agenda.find(m => m.status !== 'CLOSED')
  const picked = validDateKey(get('day')) ? get('day') : next ? dateInput(new Date(next.meetAt)) : today
  const at = new Date(picked + 'T00:00')
  const monday = shift(picked, -((at.getDay() + 6) % 7))
  const on = (date: string) => agenda.filter(m => dateInput(new Date(m.meetAt)) === date)
  const name = (date: string) => new Date(date + 'T00:00').toLocaleDateString('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' })
  const near = ['오늘', '내일', '모레'][[today, day(1), day(2)].indexOf(picked)]
  const pick = (date: string) => change({ day: date })
  return <section className={s.panel} aria-labelledby="week">
    <div className={s.row}>
      <h2 id="week">{at.getMonth() + 1}월 모임 일정</h2>
      <div className={s.weekNav}>
        <button type="button" aria-label="이전 주" onClick={() => pick(shift(picked, -7))}><ChevronLeft /></button>
        <button type="button" onClick={() => pick(today)}>오늘</button>
        <button type="button" aria-label="다음 주" onClick={() => pick(shift(picked, 7))}><ChevronRight /></button>
      </div>
    </div>
    <div className={s.week}>{Array.from({ length: 7 }, (_, i) => shift(monday, i)).map((date, i) => {
      const count = on(date).length
      return <button type="button" key={date} aria-pressed={date === picked} aria-current={date === today ? 'date' : undefined}
        onClick={() => pick(date)}>
        <span className="visually-hidden">{name(date)}{count > 0 && ', 모임 ' + count + '개'}</span>
        <small aria-hidden="true">{'월화수목금토일'[i]}</small><b aria-hidden="true">{Number(date.slice(8))}</b><i data-on={count > 0} />
      </button>
    })}</div>
    <div className={s.dayList}>
      <small aria-live="polite">{name(picked)}{near && ' · ' + near}{!on(picked).length && ' · 모임 없음'}</small>
      {on(picked).map(m => <button type="button" key={m.id} className={s.line} onClick={() => onOpen(m)}>
        <span><strong>{m.title}</strong><small>{whenText(m.meetAt)} · {m.area}</small></span><Status meal={m} />
      </button>)}
    </div>
  </section>
}

/** Warn without blocking. People may still want both, for example lunch and coffee. */
export function Clash({ at, except, live }: { at: number; except?: string; live?: boolean }) {
  const { agenda } = useReview()
  const found = clashes(agenda, at, except)
  if (!live && !found.length) return null
  const text = found.map(m => '‘' + m.title + '’ ' + whenText(m.meetAt)).join(', ')
  return <div role={live ? 'status' : undefined}>
    {found.length > 0 && <p className={s.clash}><CalendarClock /><span><strong>가까운 시간에 다른 모임이 있어요.</strong> {text}</span></p>}
  </div>
}

/** What the host changed, for diners who agreed to the earlier details. */
export function Changes({ meal }: { meal: Meal }) {
  const { notices } = useReview()
  const last = notices.find(n => n.meetingId === meal.id && n.kind === 'changed')
  const before = outdated(last?.before ?? {}, meal)
  if (!keys(before).length || meal.status === 'CLOSED') return null
  const show = (key: keyof Terms, from: Partial<Terms>) => key === 'meetAt' ? whenText(from.meetAt!) : key === 'location' ? from.location : price(from.estimatedCost)
  return <dl className={s.changes}>
    {keys(before).map(key => <div key={key}><dt>바뀐 {labels[key]}</dt>
      <dd><s><span className="visually-hidden">이전 </span>{show(key, before)}</s> <b>{show(key, meal)}</b></dd></div>)}
  </dl>
}
