import { useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { MENU_CATEGORIES, type MenuCategory } from '../src/types/domain'
import { readDraft, saveDraft } from './drafts'
import type { Meal } from './contracts'
import { dateInput, day, venues, type Venue } from './fixtures'
import { account, meetings, useReview, type ReviewDraft } from './review'
import { recoverFocus, useAction, useQuery } from './navigation'
import { outdated } from './schedule'
import { Clash } from './Agenda'
import { Empty, Go, Guest } from './Shared'
import s from './Review.module.css'

/** A restaurant from the map, as a start for the form. The real map only gives words, never a link to one of its places. */
type Place = Pick<Venue, 'id' | 'name' | 'area' | 'menu'>
function initial(meal: Meal | undefined, place: Place | undefined, home: string) {
  const at = meal && new Date(meal.meetAt)
  return {
    title: meal?.title ?? '', menuCategory: meal?.menuCategory ?? place?.menu ?? MENU_CATEGORIES[0],
    area: meal?.area ?? place?.area ?? home, location: meal?.location ?? (place ? place.name + ' 입구' : ''),
    date: at ? dateInput(at) : day(1), time: at ? at.toTimeString().slice(0, 5) : '19:00',
    maxParticipants: meal?.maxParticipants ?? 2, price: String(meal?.estimatedCost ?? ''),
    description: meal?.description ?? '', venue: meal?.venue ?? place?.id,
  }
}
type FormValues = ReturnType<typeof initial>
const same = (a: FormValues, b: FormValues) => JSON.stringify(a) === JSON.stringify(b)

export function Create() {
  const { get } = useQuery()
  const { user, meals } = useReview()
  const edit = get('edit')
  const meal = meals.find(m => m.id === edit)
  const name = account && get('place').trim().slice(0, 60)
  const place = name ? { id: name, name, area: get('area').slice(0, 20), menu: MENU_CATEGORIES.find(c => c === get('menu')) ?? '기타' } : venues.find(v => v.id === get('venue'))
  if (!user) return <><h1>모임 만들기</h1><Guest /></>
  if (edit && (!meal || meal.hostId !== user || meal.status === 'CLOSED'))
    return <Empty title="직접 만든 예정 모임만 수정할 수 있어요"><Go to="/matches">내 모임</Go></Empty>
  const draftKey = 'meal/' + user + '/' + edit
  return <Editor key={draftKey + '/' + place?.id} draftKey={draftKey} user={user} meal={meal} place={place} />
}

function Editor({ draftKey, user, meal, place }: { draftKey: string; user: string; meal?: Meal; place?: Place }) {
  const { requests, meals, person } = useReview()
  // The demo has a fixed list of neighbourhoods. Real meals can be anywhere.
  const home = account ? person(user)?.preferredArea ?? '' : '둔산동'
  const [found] = useState(() => readDraft<FormValues>(draftKey))
  const [form, setForm] = useState(found ?? initial(meal, place, home))
  const [conflict, setConflict] = useState(!!place && !!found && found.venue !== place.id)
  const [restored, setRestored] = useState(!!found && !conflict)
  const { run, error } = useAction()
  const navigate = useNavigate()
  const loc = useLocation()
  const venue = venues.find(v => v.id === form.venue)
  const at = new Date(form.date + 'T' + form.time)
  const people = meal ? requests.filter(p => p.meetingId === meal.id && p.status !== 'CANCELLED').length : 0
  const affected = people > 0 && !!meal && Object.keys(outdated(meal, { location: form.location.trim(),
    meetAt: isNaN(+at) ? meal.meetAt : at.toISOString(), estimatedCost: form.price === '' ? null : Number(form.price) })).length > 0
  function patch(change: Partial<FormValues>) {
    const next = { ...form, ...change }
    setForm(next)
    saveDraft(draftKey, same(next, initial(meal, place, home)) ? undefined : next)
  }
  function settle(keep: boolean) {
    if (!keep) {
      setForm(initial(meal, place, home))
      saveDraft(draftKey)
    }
    setConflict(false)
    setRestored(false)
    recoverFocus('meal-form')
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (conflict) return
    run(async () => {
      if (!(at.getTime() > Date.now())) throw Error('현재보다 늦은 날짜와 시간을 선택해 주세요.')
      const draft: ReviewDraft = {
        title: form.title.trim(), menuCategory: form.menuCategory, area: form.area,
        location: form.location.trim(), meetAt: at.toISOString(), maxParticipants: form.maxParticipants,
        estimatedCost: form.price === '' ? null : Number(form.price), description: form.description.trim(),
        venue: form.venue,
      }
      const result = meal ? await meetings.update(meal.id, draft) : await meetings.create(user, draft)
      saveDraft(draftKey)
      if (meal && loc.state?.parent && window.history.state?.idx > 0) navigate(-1)
      else navigate('/matches?tab=host&selected=' + result.id, { replace: true })
    }, meal ? '모집글을 수정했어요.' + (affected ? ' 참여자 ' + people + '명에게 알렸어요.' : '') : '모임을 등록했어요.')
  }
  return <>
    <h1>{meal ? '모임 수정' : '모임 만들기'}</h1>
    <p>함께 먹고 싶은 메뉴와 시간을 알려 주세요.</p>
    {conflict && <section className={s.panel} role="alert">
      <h2>작성 중인 모임이 있어요</h2>
      <p>기존 초안을 유지하거나 {place?.name} 정보로 새로 시작하세요.</p>
      <div className={s.pair}><button className={s.secondary} onClick={() => settle(true)}>초안 유지</button>
        <button className={s.primary} onClick={() => settle(false)}>새로 시작</button></div>
    </section>}
    {restored && <section className={s.panel} role="status">
      <h2>{meal ? '저장하지 않은 수정 내용이에요' : '작성하던 내용을 불러왔어요'}</h2>
      <p>{meal ? '아직 모집글에 반영되지 않았어요. 이어서 고치거나 저장된 내용으로 되돌리세요.' : '이어서 작성하거나 처음부터 새로 시작하세요.'}</p>
      <button type="button" className={s.secondary} onClick={() => settle(false)}>{meal ? '저장된 내용으로 되돌리기' : '새로 작성하기'}</button>
    </section>}
    <form className={s.detail} id="meal-form" tabIndex={-1} aria-label={meal ? '모임 수정' : '모임 만들기'} onSubmit={submit}>
      <fieldset className={s.panel} disabled={conflict}>
        {venue && <div className={s.note}>선택한 식당 · {venue.name}
          <button type="button" onClick={() => patch({ venue: undefined })}>연결 해제</button></div>}
        <label>모임 제목<input name="title" required maxLength={50} placeholder="예) 저녁에 삼겹살 같이 드실 분"
          value={form.title} onChange={e => patch({ title: e.target.value })} /></label>
        <div className={s.pair}>
          <label>메뉴<select name="menu" value={form.menuCategory}
            onChange={e => patch({ menuCategory: e.target.value as MenuCategory })}>
            {MENU_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
          {account ? <label>동네<input name="area" required maxLength={20} list="areas" placeholder="예) 대전 둔산동" pattern=".*\S.*" title="동네를 적어 주세요"
            value={form.area} onChange={e => patch({ area: e.target.value })} />
            <datalist id="areas">{[...new Set(meals.map(m => m.area))].map(a => <option key={a} value={a} />)}</datalist></label>
            : <label>동네<select name="area" value={form.area} onChange={e => patch({ area: e.target.value, venue: undefined })}>
              {[...new Set(venues.map(v => v.area))].map(a => <option key={a}>{a}</option>)}</select></label>}
        </div>
        <label>만날 장소<input name="location" required maxLength={70} placeholder="예) 시청역 5번 출구"
          value={form.location} onChange={e => patch({ location: e.target.value })} /></label>
        <div className={s.pair}>
          <label>날짜<input type="date" name="date" required min={day(0)} max={day(365)} value={form.date} onChange={e => patch({ date: e.target.value })} /></label>
          <label>시간<input type="time" name="time" required value={form.time} onChange={e => patch({ time: e.target.value })} /></label>
        </div>
        <Clash live at={+at} except={meal?.id} />
        <div className={s.pair}>
          <label>정원 (호스트 포함)<select name="capacity" value={form.maxParticipants} onChange={e => patch({ maxParticipants: +e.target.value })}>
            {[2, 3, 4, 5, 6, 7, 8].map(n => <option key={n} disabled={n <= (meal?.confirmedCount ?? 0)}>{n}</option>)}</select></label>
          <label>1인 예상 비용 (원)<input name="price" type="number" min="0" max="10000000" step="1" inputMode="numeric"
            placeholder="미정" value={form.price} onChange={e => patch({ price: e.target.value })} /></label>
        </div>
        <div className={s.presets}>{[10000, 15000, 20000].map(price =>
          <button type="button" key={price} onClick={() => patch({ price: String(price) })}>{price.toLocaleString('ko-KR')}원</button>)}</div>
        <label>한 줄 소개<textarea name="description" maxLength={250} placeholder="가볍게 식사만 하고 헤어져요."
          value={form.description} onChange={e => patch({ description: e.target.value })} /></label>
      </fieldset>
      <section className={s.panel}>
        <h2>예상 식사비</h2>
        <div className={s.row}>{form.maxParticipants}명 합계
          <h2 aria-live="polite">{form.price === '' ? '비용 미정' : (Number(form.price) * form.maxParticipants).toLocaleString('ko-KR') + '원'}</h2></div>
        <p>식사비는 현장에서 각자 정산해요.</p>
        <p role="status">{affected && '저장하면 신청자와 참여자 ' + people + '명에게 바뀐 내용을 알려요.'}</p>
        {error && <p role="alert">{error}</p>}
        <button className={s.primary} type="submit" disabled={conflict}>{meal ? '수정 저장' : '모임 등록하기'}</button>
        <small>{account ? '모집글은 누구나 볼 수 있어요. 연락처나 집 주소는 적지 마세요.' : '체험용 모임은 이 탭에서만 보여요. 실제 연락처는 입력하지 마세요.'}</small>
      </section>
    </form>
  </>
}
