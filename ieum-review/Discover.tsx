import { useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { ChevronRight, Clock, Map, MapPin, RotateCcw, Search } from 'lucide-react'
import { BRAND_ARTWORK, CATEGORY_ARTWORK } from '../src/components/ui/artworkSources'
import { MENU_CATEGORIES } from '../src/types/domain'
import { dateInput, day, venues, type Meal } from './fixtures'
import { canChat, cost, meetings, useReview } from './review'
import { useAction, useQuery, useBack } from './navigation'
import { Capacity, Empty, Go, Identity, MealGrid, Save, SavedLink, Status, When } from './Shared'
import s from './Review.module.css'

export function Home() {
  const { meals, user, mine } = useReview()
  const open = meals.filter(m => m.status === 'OPEN' && m.hostId !== user &&
    (!mine(m.id) || (mine(m.id)?.status === 'CANCELLED' && !mine(m.id)?.denied)))
  return <>
    <section className={s.hero}>
      <div><h1>동네에서 함께 먹어요</h1><p>먹고 싶은 메뉴를 고르고 모임에 신청하세요.</p></div>
      <img src={BRAND_ARTWORK.hero.src} alt="" />
      <div className={s.pair}>
        <Go to="/explore" id="find" className={s.primary}><Search />모임 찾기</Go>
        <Go to="/nearby" id="near" className={s.secondary}><Map />주변 식당 지도</Go>
      </div>
    </section>
    <div className={s.section}><h2>참여할 수 있는 모임</h2><Go to="/explore" id="all">전체 보기<ChevronRight /></Go></div>
    {open.length ? <MealGrid list={open.slice(0, 3)} /> : <p>지금 신청할 수 있는 모임이 없어요.</p>}
    <div className={s.section}><h2>원하는 모임이 없나요?</h2><Go to="/create" id="create">직접 만들기<ChevronRight /></Go></div>
    <p className={s.note}>참여를 신청하면 모임장이 확인해요. 승인이 끝나면 ‘내 모임’에서 함께 먹을 사람들과 채팅할 수 있어요.</p>
  </>
}

export function Explore() {
  const { meals } = useReview()
  const { get, change } = useQuery()
  const [more, setMore] = useState(Boolean(get('area') || get('status') || get('date') || get('limit')))
  const price = get('limit')
  const query = get('q').trim().toLowerCase()
  const list = meals.filter(m => [m.title, m.description, m.menuCategory, m.location, m.area].join(' ').toLowerCase().includes(query)
    && (!get('menu') || get('menu') === m.menuCategory)
    && (!get('area') || get('area') === m.area)
    && (!get('date') || get('date') === dateInput(new Date(m.meetAt)))
    && (!get('status') || get('status') === m.status)
    && (!price || (m.estimatedCost != null && m.estimatedCost <= Number(price))))
  const reset = () => { change({}, true); setMore(false) }
  return <>
    <div className={s.row}><h1>모임 찾기</h1><SavedLink /></div>
    <div className={s.search}><Search /><input name="q" aria-label="모임 검색" type="search" maxLength={80}
      placeholder="메뉴나 동네를 검색해 보세요" value={get('q')} onChange={e => change({ q: e.target.value })} /></div>
    <div className={s.wrap}>
      <button className={s.chip} aria-pressed={get('date') === day(1)}
        onClick={() => change({ date: get('date') === day(1) ? '' : day(1) })}>내일</button>
      <button className={s.chip} aria-pressed={price === '15000'}
        onClick={() => change({ limit: price === '15000' ? '' : '15000' })}>15,000원 이하</button>
      <select name="menu" className={s.chip} aria-label="메뉴" value={get('menu')} onChange={e => change({ menu: e.target.value })}>
        <option value="">메뉴</option>{MENU_CATEGORIES.map(c => <option key={c}>{c}</option>)}
      </select>
      <button className={s.chip} aria-expanded={more} onClick={() => setMore(!more)}>
        {more ? '접기' : '상세 필터'}{!more && (get('area') || get('status') || (get('date') && get('date') !== day(1)) || (price && price !== '15000')) && ' · 적용 중'}
      </button>
    </div>
    {more && <div className={s.filters}>
      <label>날짜<input name="date" type="date" value={get('date')} onChange={e => change({ date: e.target.value })} /></label>
      <label>동네<select name="area" value={get('area')} onChange={e => change({ area: e.target.value })}>
        <option value="">전체 지역</option>{[...new Set(meals.map(m => m.area))].map(a => <option key={a}>{a}</option>)}
      </select></label>
      <label>모집 상태<select name="status" value={get('status')} onChange={e => change({ status: e.target.value })}>
        <option value="">모든 상태</option><option value="OPEN">모집 중</option><option value="FULL">정원 마감</option><option value="CLOSED">모집 종료</option>
      </select></label>
      <label>1인 최대 비용 (원)<input name="limit" type="number" min="0" value={price} placeholder="제한 없음" onChange={e => change({ limit: e.target.value })} /></label>
    </div>}
    <div className={s.results}>
      <h3 aria-live="polite">모임 {list.length}개</h3>
      <Go to="/nearby" id="near" className={s.secondary}><Map />주변 식당 지도</Go>
      <button onClick={reset}><RotateCcw />필터 초기화</button>
    </div>
    {list.length ? <MealGrid list={list} /> : <Empty title="조건에 맞는 모임이 없어요">
      <p>검색어나 필터를 바꿔서 다른 모임을 찾아보세요.</p><button className={s.primary} onClick={reset}>모든 모임 보기</button>
    </Empty>}
  </>
}

export function Cancel({ meal }: { meal: Meal }) {
  const { user } = useReview()
  const [confirm, setConfirm] = useState(false)
  const { error, run } = useAction()
  if (meal.status === 'CLOSED') return null
  return confirm ? <>
    <p role="alert">참여를 취소할까요? 확정된 자리가 있다면 다른 사람에게 돌아가요.</p>
    <div className={s.pair}><button className={s.secondary} onClick={() => setConfirm(false)}>돌아가기</button>
      <button className={s.primary} onClick={() => run(() => meetings.cancelJoin(meal.id, user))}>취소 확인</button></div>
    {error && <p role="alert">{error}</p>}
  </> : <button className={s.secondary} onClick={() => setConfirm(true)}>참여 취소</button>
}

function Join({ meal: m }: { meal: Meal }) {
  const { user, mine } = useReview()
  const p = mine(m.id)
  const { error, run } = useAction()
  if (m.status === 'CLOSED') return <p>이미 끝난 모임이에요.</p>
  if (user === m.hostId) return <>
    <Go to={'/matches?tab=host&selected=' + m.id} className={s.primary}>신청 관리</Go>
    <Go to={'/create?edit=' + m.id} className={s.secondary}>모집글 수정</Go>
  </>
  if (p?.denied) return <p>호스트가 이번 신청을 거절했어요.</p>
  if (p?.status === 'PENDING' || canChat(m)) return <>
    <Go to={'/matches?selected=' + m.id} id="participation" className={s.primary}>내 모임에서 보기</Go>
    {p?.status === 'PENDING' && <p>호스트의 승인을 기다리고 있어요.</p>}
    <Cancel meal={m} />
  </>
  if (m.status === 'FULL') return <button disabled className={s.secondary}>정원 마감</button>
  if (!user) return <><Identity login /><p>로그인 후 참여 신청을 눌러 주세요.</p></>
  return <>
    <button className={s.primary} onClick={() => run(() => meetings.requestJoin(m.id, user))}>참여 신청</button>
    <small>호스트가 승인하면 참여가 확정돼요.</small>
    {error && <p role="alert">{error}</p>}
  </>
}

export function Detail() {
  const { id } = useParams()
  const { meals, person } = useReview()
  const m = meals.find(item => item.id === id)
  const loc = useLocation()
  const back = useBack()
  if (!m) return <Empty title="모임을 찾을 수 없어요"><Go to="/explore">다른 모임 보기</Go></Empty>
  const venue = venues.find(v => v.id === m.venue)
  const host = person(m.hostId)?.nickname
  return <div className={s.detail}>
    <section className={s.stack}>
      <img className={s.cover} src={CATEGORY_ARTWORK[m.menuCategory]} alt={m.menuCategory} />
      <div className={s.row}><Status meal={m} /><Save meal={m} inline /></div>
      <h1>{m.title}</h1>
      <div className={s.inline}><Clock /><When meal={m} /></div>
      <div className={s.inline}><MapPin />대전 서구 {m.area} · {m.location}</div>
      {venue && (loc.state?.parent === '/nearby' ?
        <button className={s.secondary} onClick={() => back('/nearby')}><Map />{venue.name} 지도 보기</button> :
        <Go className={s.secondary} id="restaurant" to={'/nearby?pin=' + venue.id}><Map />{venue.name} 지도 보기</Go>)}
    </section>
    <div className={s.stack}>
      <section className={s.panel}>
        <div className={s.row}><div><small>1인 예상 비용</small><h2>{cost(m)}</h2></div><Capacity meal={m} /></div>
        <Join meal={m} />
      </section>
      <section className={s.panel}>
        <div className={s.inline}><b className={s.avatar}>{host?.slice(0, 1)}</b><div><strong>{host}</strong><p>호스트 · {m.area}</p></div></div>
        <p>{m.description || '함께 맛있는 식사해요.'}</p>
      </section>
      <p className={s.note}>식사비는 현장에서 각자 정산해요. 모임은 공개된 식당에서 진행해 주세요.</p>
    </div>
  </div>
}
