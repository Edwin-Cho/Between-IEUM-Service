// The Kakao Maps Web SDK behind MapProvider. It loads when the map page asks for it, and only a build with a key contains it.
// Nothing from Kakao is saved: their rules allow no copies without permission. See Reference/MAP.md in the workspace.
import { MENU_CATEGORIES } from '../src/types/domain'
import type { MapProvider, Point, Restaurant, Spot } from './contracts'

interface LatLng { getLat(): number; getLng(): number }
interface KakaoMap { getCenter(): LatLng; getLevel(): number; setLevel(level: number): void; setBounds(bounds: Bounds, top: number, right: number, bottom: number, left: number): void }
interface Bounds { extend(at: LatLng): void }
interface Overlay { setMap(map: KakaoMap | null): void; setZIndex(z: number): void }
/** Coordinates and distances arrive as text. An address result has no place_name. */
interface Row { id: string; place_name?: string; address_name: string; category_name: string; distance: string; place_url: string; x: string; y: string }
type Answer = (rows: Row[], status: 'OK' | 'ZERO_RESULT' | 'ERROR', page?: { hasNextPage: boolean }) => void
interface Sdk {
  load(ready: () => void): void
  LatLng: new (lat: number, lng: number) => LatLng
  LatLngBounds: new () => Bounds
  Map: new (box: HTMLElement, options: object) => KakaoMap
  CustomOverlay: new (options: object) => Overlay
  event: { addListener(target: object, name: string, call: () => void): void }
  services: {
    SortBy: { DISTANCE: unknown }
    Places: new () => { keywordSearch(text: string, done: Answer, options?: object): void; categorySearch(code: string, done: Answer, options?: object): void }
    Geocoder: new () => { addressSearch(text: string, done: Answer, options?: object): void }
  }
}

const near = 1000
function within<T>(ms: number, text: string, start: (resolve: (value: T) => void, reject: () => void) => void) {
  return new Promise<T>((resolve, reject) => {
    const fail = () => { clearTimeout(timer); reject(Error(text)) }
    const timer = setTimeout(fail, ms)
    start(value => { clearTimeout(timer); resolve(value) }, fail)
  })
}
/** A used-up quota also arrives as ERROR, so nothing is asked again by itself. */
const ask = (send: (done: Answer) => void) => within<{ rows: Row[]; more: boolean }>(8000, '식당을 찾지 못했어요. 잠시 후 다시 시도해 주세요.', (resolve, reject) =>
  send((rows, status, page) => status === 'ERROR' ? reject() : resolve({ rows: status === 'OK' ? rows : [], more: !!page?.hasNextPage })))

const toSpot = (row: Row): Spot => ({ name: row.place_name ?? row.address_name, address: row.place_name ? row.address_name : '', lat: Number(row.y), lng: Number(row.x) })
/** "대전 서구 둔산동 921" is 대전 둔산동, and "경기 성남시 분당구 정자동 1" is 성남시 정자동. */
function areaOf(address: string) {
  const [region, ...rest] = address.split(' ')
  const city = /[시군]$/.test(rest[0] ?? '') ? rest[0] : region
  return [city, rest.find(part => part !== city && /[동읍면가]$/.test(part))].filter(Boolean).join(' ')
}
function toRestaurant(row: Row): Restaurant {
  // "음식점 > 한식 > 육류,고기 > 족발,보쌈"
  const menu = MENU_CATEGORIES.find(name => row.category_name.includes(name)) ?? '기타'
  const kind = row.category_name.split(' > ')[1] ?? '음식점'
  return { id: row.id, name: row.place_name ?? '', menu, kind: menu === '기타' || menu === kind ? kind : kind + ' · ' + menu, address: row.address_name, area: areaOf(row.address_name),
    distance: Number(row.distance), url: 'https://place.map.kakao.com/' + encodeURIComponent(row.id), lat: Number(row.y), lng: Number(row.x) }
}

export function createKakaoMaps(key: string): MapProvider {
  let sdk: Promise<Sdk> | undefined
  function load() {
    if (sdk) return sdk
    const script = document.createElement('script')
    return sdk = within<Sdk>(10_000, '지도를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.', (resolve, reject) => {
      script.src = 'https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + encodeURIComponent(key)
      script.onerror = reject // Also for a wrong key and an address that is not registered
      script.onload = () => {
        const maps = (window as { kakao?: { maps: Sdk } }).kakao?.maps
        if (maps) maps.load(() => resolve(maps))
        else reject()
      }
      document.head.append(script)
    }).catch(e => { sdk = undefined; script.remove(); throw e })
  }
  return {
    async find(text) {
      const { services } = await load()
      const places = new services.Places()
      const word = (options = {}) => ask(done => places.keywordSearch(text, done, { size: 10, ...options }))
      const first = text.endsWith('역') ? () => word({ category_group_code: 'SW8' }) : () => ask(done => new services.Geocoder().addressSearch(text, done, { size: 10 }))
      const { rows } = await first()
      return (rows.length ? rows : (await word()).rows).map(toSpot)
    },
    async restaurants({ lat, lng }, page) {
      const { services, LatLng } = await load()
      const { rows, more } = await ask(done => new services.Places().categorySearch('FD6', done, { location: new LatLng(lat, lng), radius: near, sort: services.SortBy.DISTANCE, page }))
      return { list: rows.map(toRestaurant), more }
    },
    async draw(box, center, on) {
      const maps = await load()
      const at = ({ lat, lng }: Point) => new maps.LatLng(lat, lng)
      // On a computer the wheel scrolls the page. On a phone the same option is the pinch.
      const map = new maps.Map(box, { center: at(center), level: 4, scrollwheel: matchMedia('(pointer: coarse)').matches })
      maps.event.addListener(map, 'dragend', on.move)
      maps.event.addListener(map, 'zoom_changed', on.zoom)
      return {
        fit(points) {
          const bounds = new maps.LatLngBounds()
          points.forEach(p => bounds.extend(at(p)))
          map.setBounds(bounds, 48, 72, 32, 32) // Room for the chosen name above a pin, and for the zoom buttons
          if (map.getLevel() < 3) map.setLevel(3)
        },
        pin(node, point) {
          const overlay = new maps.CustomOverlay({ map, content: node, position: at(point), clickable: true })
          return { front: on => overlay.setZIndex(on ? 1 : 0), remove: () => overlay.setMap(null) }
        },
        zoom: step => map.setLevel(map.getLevel() - step),
        scale: () => 2 ** (map.getLevel() - 3), // Level 3 is one metre to a pixel, and each level doubles it.
        center: () => ({ lat: map.getCenter().getLat(), lng: map.getCenter().getLng() }),
      }
    },
  }
}
