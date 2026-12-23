import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, List, Map, MapPin, Minus, Plus, Search, Utensils } from 'lucide-react'
import type { Drawing, MapProvider, Point, Restaurant, Spot } from './contracts'
import { recoverFocus, useQuery } from './navigation'
import { useReview } from './review'
import { Empty, Go } from './Shared'
import s from './Review.module.css'

interface Found { term: string; spots: Spot[]; spot?: Spot; list: Restaurant[]; more: boolean; page: number }
/** Only in memory, so that Back shows the same restaurants without asking Kakao again. */
let last: Found | undefined
const HERE = '지도 가운데'
const mapLink = (text: string) => 'https://map.kakao.com/link/search/' + encodeURIComponent(text)
const metres = (a: Point, b: Point) => Math.hypot((a.lat - b.lat) * 111_000, (a.lng - b.lng) * 111_000 * Math.cos(a.lat * Math.PI / 180))
/** One pin for restaurants whose pins would cover each other. The nearest one gives the position. */
function bundle(list: Restaurant[], reach: number) {
  const pins: Restaurant[][] = []
  for (const r of list) {
    const pin = pins.find(([first]) => metres(first, r) < reach)
    if (pin) pin.push(r)
    else pins.push([r])
  }
  return pins
}

export function Outside({ href, children, className, id }: { href: string; children: ReactNode; className?: string; id?: string }) {
  return <a href={href} target="_blank" rel="noreferrer" className={className} id={id}>{children}<ExternalLink /><span className="visually-hidden">새 창</span></a>
}
/** The host's own words, looked up by the person who wants to go there. */
export function OnMap({ place }: { place: string }) {
  return <Outside href={mapLink(place)} className={s.secondary} id="on-map">카카오맵에서 찾기</Outside>
}

/** React draws into a node that the map keeps in place. */
function Pin({ map, at, front = false, children }: { map: Drawing; at: Point; front?: boolean; children: ReactNode }) {
  const [node] = useState(() => document.createElement('div'))
  const pin = useRef<ReturnType<Drawing['pin']>>(undefined)
  const { lat, lng } = at
  useEffect(() => {
    pin.current = map.pin(node, { lat, lng })
    return pin.current.remove
  }, [map, node, lat, lng])
  useEffect(() => pin.current?.front(front), [front, map, lat, lng])
  return createPortal(children, node)
}

function Canvas({ maps, found, pins, current, rescale, pick, here, fail }: { maps: MapProvider; found: Found & { spot: Spot }; pins: Restaurant[][]; current?: Restaurant
  rescale: (scale: number) => void; pick: (r: Restaurant) => void; here: (at: Point) => void; fail: (e: unknown) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<Drawing>()
  const [moved, setMoved] = useState(false)
  const { spot, list } = found
  const [shown, setShown] = useState(spot)
  if (shown !== spot) { setShown(spot); setMoved(false) }
  const start = useRef({ maps, spot, rescale, fail })
  useEffect(() => {
    let open = true
    let drawing: Drawing | undefined
    const { maps, spot, rescale, fail } = start.current
    const zoom = () => { if (open && drawing) rescale(drawing.scale()) }
    maps.draw(box.current!, spot, { move: () => setMoved(true), zoom }).then(drawn => { drawing = drawn; zoom(); if (open) setMap(drawn) }, e => { if (open) fail(e) })
    return () => { open = false }
  }, [])
  // The person chose this view themselves when they searched in the middle of the map.
  useEffect(() => { if (spot.name !== HERE) map?.fit([spot, ...list]) }, [map, spot, list])
  return <div className={s.realMap}>
    <div ref={box} role="group" aria-label="식당 지도" />
    {map && <>
      <Pin map={map} at={spot}><b className={s.spot}>{spot.name}</b></Pin>
      {pins.map(group => {
        const chosen = group.find(r => r.id === current?.id), first = chosen ?? group[0]
        return <Pin key={group[0].id} map={map} at={group[0]} front={!!chosen}>
          <div className={s.pinned}><button className={s.pin} aria-pressed={!!chosen} aria-label={first.name + (group.length > 1 ? ' 등 ' + group.length + '곳' : '')} onClick={() => pick(first)}>
            <span>{group.length > 1 ? group.length + '곳' : <Utensils />}</span></button>{chosen && <b aria-hidden="true">{chosen.name}</b>}</div>
        </Pin>
      })}
      <div className={s.zoom}>
        <button aria-label="지도 확대" onClick={() => map.zoom(1)}><Plus /></button>
        <button aria-label="지도 축소" onClick={() => map.zoom(-1)}><Minus /></button>
      </div>
      {moved && <button className={s.here} onClick={() => { setMoved(false); here(map.center()); recoverFocus() }}><Search />이 지역에서 찾기</button>}
    </>}
  </div>
}

export function Restaurants({ maps }: { maps: MapProvider }) {
  const { shown: meals, user, person } = useReview()
  const { get, change } = useQuery()
  const home = person(user)?.preferredArea.trim() ?? ''
  const term = (get('near').trim() || home).slice(0, 40)
  const listed = get('view') === 'list'
  const [kept, setFound] = useState(last)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ text: string; retry: () => void }>()
  const [scale, setScale] = useState(2)
  const turn = useRef(0)
  // While the next search runs, the earlier restaurants stay, and with them the map.
  const found = term && (kept?.term === term || !problem) ? kept : undefined
  const current = found?.list.find(r => r.id === get('pin')) ?? found?.list[0]
  const pins = bundle(found?.list ?? [], 36 * scale)
  const others = !listed && current ? pins.find(pin => pin.includes(current))!.filter(r => r !== current) : []
  const word = term.split(' ').at(-1)!
  const near = meals.some(m => m.status !== 'CLOSED' && (m.area + ' ' + m.location).includes(word))

  /** Only the newest search may answer. A failed one waits for the person, because every try counts towards the daily limit. */
  async function run(task: () => Promise<Found>) {
    const own = ++turn.current
    setBusy(true)
    setProblem(undefined)
    try {
      const next = await task()
      if (own === turn.current) setFound(last = next)
    } catch (e) {
      if (own === turn.current) setProblem({ text: e instanceof Error && !(e instanceof TypeError) ? e.message : '식당을 찾지 못했어요. 잠시 후 다시 시도해 주세요.', retry: () => { void run(task) } })
    } finally { if (own === turn.current) setBusy(false) }
  }
  const around = async (spot: Spot, spots: Spot[]) => ({ term, spots, spot, page: 1, ...await maps.restaurants(spot, 1) })
  function search() {
    void run(async () => {
      const city = home.split(' ')[0]
      // Many cities have a 시청역. The one in the person's own city comes first.
      const spots = (await maps.find(term)).sort((a, b) => +(b.name + b.address).includes(city) - +(a.name + a.address).includes(city))
      return spots[0] ? around(spots[0], spots) : { term, spots, list: [], more: false, page: 1 }
    })
  }
  const begin = useRef(search)
  useEffect(() => { begin.current = search })
  useEffect(() => {
    const latest = turn
    if (term && last?.term !== term) begin.current()
    // An answer for a place that the person left counts for nothing.
    return () => { latest.current++; setBusy(false); setProblem(undefined) }
  }, [term])

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const near = String(new FormData(e.currentTarget).get('near')).trim()
    if (near === term) search()
    else change({ near, pin: '' })
  }
  const details = current && <section aria-live="polite" className={s.panel}>
    <div><h2>{current.name}</h2><p>{current.kind} · {found!.spot!.name}에서 직선 {current.distance}m</p><p>{current.address}</p></div>
    <Go to={'/create?' + new URLSearchParams({ place: current.name, area: current.area, menu: current.menu })} id="prefill" className={s.primary}>이 식당에서 모임 만들기</Go>
    <Outside href={current.url} className={s.secondary}>카카오맵에서 보기</Outside>
    {others.length > 0 && <div><small>바로 옆 식당</small><div className={s.wrap}>{others.map(r =>
      <button key={r.id} className={s.chip} onClick={() => { change({ pin: r.id }); recoverFocus() }}>{r.name}</button>)}</div></div>}
  </section>
  return <>
    <div className={s.row}><h1>주변 식당 지도</h1>
      {!!found?.list.length && <button className={s.secondary} onClick={() => change({ view: listed ? '' : 'list' })}>
        {listed ? <><Map />지도 보기</> : <><List />목록 보기</>}</button>}
    </div>
    <form className={s.around} role="search" onSubmit={submit}>
      <div className={s.search}><Search /><input key={term} name="near" aria-label="역이나 동네" required maxLength={40} pattern=".*\S.*" title="역이나 동네 이름을 적어 주세요"
        placeholder="예) 시청역, 둔산동" defaultValue={term} enterKeyHint="search" autoComplete="off" /></div>
      <button className={s.primary} aria-disabled={busy}>찾기</button>
    </form>
    {problem && <div className={s.problem} role="alert">{problem.text}
      <button className={s.small} onClick={() => { problem.retry(); recoverFocus() }}>다시 시도</button></div>}
    {problem && !found && <Empty title="지도 없이도 모임을 만들 수 있어요">
      <Outside href={mapLink(term + ' 식당')} className={s.secondary}>카카오맵에서 찾기</Outside><Go to="/create" className={s.primary}>모임 만들기</Go></Empty>}
    {!term && <Empty title="어디에서 먹을까요?"><p>역이나 동네 이름을 적으면 가까운 식당을 보여 드려요.</p></Empty>}
    {busy && !found && <p className={s.loading} role="status">식당을 찾고 있어요.</p>}
    {found && !found.spot && <Empty title={'‘' + found.term + '’ 위치를 찾지 못했어요'}><p>역이나 동네 이름을 다시 확인해 주세요.</p></Empty>}
    {found?.spot && <div className={listed ? undefined : s.nearby} aria-busy={busy}>
      <div className={s.places}>
        {(found.spots.length > 1 || found.spot.name === HERE) && <label className={s.station}><MapPin /><select name="spot" aria-label="기준 위치" value={found.spots.indexOf(found.spot)}
          onChange={e => { void run(() => around(found.spots[+e.target.value], found.spots)); change({ pin: '' }) }}>
          {found.spot.name === HERE && <option value={-1}>{HERE}</option>}
          {found.spots.map((x, i) => <option value={i} key={i}>{x.name}{x.address && ' · ' + x.address}</option>)}
        </select></label>}
        {listed ? <div className={s.list} role="group" aria-label="식당 목록">{found.list.map(r => <Fragment key={r.id}>
          <button id={'pin-' + r.id} aria-pressed={r === current} onClick={() => change({ pin: r.id })}><span>{r.name}</span><span>{r.kind} · {r.distance}m</span></button>
          {r === current && details}</Fragment>)}</div>
          : <Canvas maps={maps} found={found as Found & { spot: Spot }} pins={pins} current={current} rescale={setScale} pick={r => change({ pin: r.id })} fail={e => { void run(() => Promise.reject(e)) }}
            here={at => { void run(() => around({ name: HERE, address: '', ...at }, found.spots)); change({ pin: '' }) }} />}
        <div className={s.caption}><span role="status">{busy ? '식당을 찾고 있어요.' : found.list.length ? '가까운 식당 ' + found.list.length + '곳' : ''}</span>
          {found.more && <button className={s.small} disabled={busy} onClick={() => run(async () => {
            const next = await maps.restaurants(found.spot!, found.page + 1)
            return { ...found, ...next, page: found.page + 1, list: [...found.list, ...next.list.filter(r => !found.list.some(x => x.id === r.id))] }
          })}>더 보기</button>}</div>
      </div>
      {!current ? <Empty title="1km 안에 식당이 없어요"><p>다른 역이나 동네로 찾아보세요.</p></Empty> : !listed && details}
    </div>}
    {found?.spot && near && <Go to={'/explore?q=' + encodeURIComponent(word)} id="near-meals" className={s.secondary}>‘{word}’ 모임 찾아보기</Go>}
    <small>식당 정보는 카카오맵에서 가져와요. 영업시간과 자리는 식당에 확인해 주세요.</small>
  </>
}
