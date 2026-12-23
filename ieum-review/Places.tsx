import { List, Map, MapPin, Users, ChevronRight } from 'lucide-react'
import { CATEGORY_ARTWORK } from '../src/components/ui/artworkSources'
import type { Meal } from './contracts'
import { venues } from './fixtures'
import { account, maps, seats, useReview } from './review'
import { Restaurants } from './Restaurants'
import { price } from './schedule'
import { useQuery } from './navigation'
import { Capacity, Empty, Go, Save, Status, When } from './Shared'
import s from './Review.module.css'

/** The restaurants on the sample map are invented, so with real accounts only the real map may appear. */
export function Nearby() {
  return maps ? <Restaurants maps={maps} /> : account ? <><h1>주변 식당 지도</h1><Empty title="식당 지도를 준비하고 있어요"><Go to="/explore" className={s.primary}>모임 찾기</Go></Empty></> : <SampleMap />
}

function SampleMap() {
  const { shown: meals } = useReview()
  const { get, change } = useQuery()
  const list = get('view') === 'list'
  const filtered = get('only') === '1'
  const stations = [...new Set(venues.map(v => v.station))]
  const station = stations.find(x => x === get('station')) ?? venues.find(v => v.id === get('pin'))?.station ?? stations[0]
  const groups = (id: string) => meals.filter(m => m.venue === id && m.status !== 'CLOSED')
  const places = venues.filter(v => v.station === station)
  const shown = places.filter(v => !filtered || groups(v.id).length)
  const current = shown.find(v => v.id === get('pin')) ?? shown[0]
  const count = shown.reduce((n, v) => n + groups(v.id).length, 0)
  return <>
    <div className={s.row}><h1>주변 식당 지도</h1>
      <button className={s.secondary} onClick={() => change({ view: list ? '' : 'list' })}>
        {list ? <><Map />지도 보기</> : <><List />목록 보기</>}
      </button>
    </div>
    <div className={s.row}>
      <label className={s.station}><MapPin /><select name="station" aria-label="기준 위치" value={station}
        onChange={e => change({ station: e.target.value, pin: '' })}>
        {stations.map(x => <option value={x} key={x}>{x} 주변</option>)}
      </select></label>
      <button className={s.chip} aria-pressed={filtered}
        onClick={() => change({ only: filtered ? '' : '1' })}>모임 있는 곳만</button>
    </div>
    <div className={s.nearby}>
      <div>
        <div className={list ? s.list : s.map} role="group" aria-label="가상 식당 위치">
          {!list && <><span className={s.park} /><span className={s.road} /><b>{station}</b></>}
          {shown.map(v => {
            const n = groups(v.id).length
            return <button key={v.id} id={'pin-' + v.id} data-slot={places.indexOf(v) + 1} aria-pressed={current?.id === v.id}
              aria-label={list ? undefined : v.name + ', ' + (n ? '모임 ' + n + '개' : '식당, 예정된 모임 없음')} onClick={() => change({ pin: v.id })}>
              {list && <span>{v.name} · 직선 {v.distance}m</span>}
              <span>{n ? <><Users />모임 {n}개</> : <><MapPin />식당</>}</span>
            </button>
          })}
        </div>
        <div className={s.caption}><span>식당 {shown.length}곳 · 모임 {count}개</span>가상 지도 · 예시 거리</div>
      </div>
      {current ? <section aria-live="polite" className={s.panel}>
        <div className={s.summary}>
          <img alt="" src={CATEGORY_ARTWORK[current.menu]} />
          <div><h2>{current.name}</h2><p>{current.menu} · {station}에서 직선 {current.distance}m</p></div>
        </div>
        {groups(current.id).map(m => <div className={s.placeMeal} key={m.id}>
          <div className={s.row}><h3>{m.title}</h3><Status meal={m} personal={false} /></div>
          <p><When meal={m} /> · {m.estimatedCost != null && '1인 약 '}{price(m.estimatedCost)}</p>
          <Capacity meal={m} available />
          <Go className={s.primary} to={'/meetings/' + m.id} id={'place-' + m.id}>모임 상세 보기<ChevronRight /></Go>
        </div>)}
        {!groups(current.id).length && <p>아직 이 식당에 예정된 모임이 없어요.</p>}
        <Go to={'/create?venue=' + current.id} id="prefill" className={groups(current.id).length ? s.small : s.primary}>
          이 식당에서 모임 만들기
        </Go>
      </section> : <Empty title="예정된 모임이 없어요"><button className={s.primary} onClick={() => change({ only: '' })}>모든 식당 보기</button></Empty>}
    </div>
    <small>체험용 식당과 위치예요. 남은 자리는 식당 좌석이 아닌 모임의 참여 가능 인원이에요.</small>
  </>
}

function Compare({ meal: m }: { meal: Meal }) {
  return <article className={s.compare}>
    <img src={CATEGORY_ARTWORK[m.menuCategory]} alt="" /><Save meal={m} />
    <div><Status meal={m} personal={false} /><h2>{m.title}</h2></div>
    <div><small>1인 예상 비용</small><strong>{price(m.estimatedCost)}</strong></div>
    <div><small>시작 시간</small><b><When meal={m} /></b></div>
    <div><small>동네</small><b>{m.area}</b></div>
    <div><small>남은 자리</small><b>{m.status === 'CLOSED' ? '신청 마감' : seats(m) + '자리 남음'}</b></div>
    <Go id={'compare-' + m.id} to={'/meetings/' + m.id} className={s.secondary}>모임 보기<ChevronRight /></Go>
  </article>
}

export function Saved() {
  const { get, change } = useQuery()
  const { meals, saved } = useReview()
  const sort = get('sort') || 'recent'
  // Look up the current projection so changes to seats and prices are immediately visible.
  const list = saved.flatMap(id => meals.filter(m => m.id === id))
  if (sort === 'cost') list.sort((a, b) => (a.estimatedCost ?? Infinity) - (b.estimatedCost ?? Infinity))
  const open = (m: Meal) => m.status === 'OPEN' ? seats(m) : 0
  if (sort === 'seats') list.sort((a, b) => open(b) - open(a))
  return <>
    <div className={s.row}><h1>저장한 모임</h1><span className={s.badge}>{list.length}개</span></div>
    {list.length !== saved.length && <p>더 이상 볼 수 없는 모임은 비교에서 제외했어요.</p>}
    {!list.length ? <Empty title="비교할 모임을 저장해 보세요">
      <p>모임 카드의 책갈피를 누르면 여기에 모여요.</p><Go to="/explore" className={s.primary}>모임 찾기</Go>
    </Empty> : <>
      <p>시간과 비용을 비교한 뒤 모임을 골라 보세요.</p>
      <div className={s.wrap}>{Object.entries({ recent: '최근 저장순', cost: '낮은 비용순', seats: '빈자리 많은 순' }).map(([key, label]) =>
        <button key={key} className={s.chip} aria-pressed={sort === key} onClick={() => change({ sort: key })}>{label}</button>)}</div>
      <section className={s.comparison}>{list.map(m => <Compare key={m.id} meal={m} />)}</section>
      <Go to="/explore" id="more">다른 모임도 찾아보기<ChevronRight /></Go>
    </>}
    <small>저장한 목록은 이 기기에 계정마다 따로 보관돼요. 저장해도 참여 신청이 되지는 않아요.</small>
  </>
}
