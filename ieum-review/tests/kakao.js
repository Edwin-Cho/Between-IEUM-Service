// A pretend Kakao Maps SDK for the tests, with the shapes and limits of the real one (compared on 23 December 2026). Every place is invented.
// A test sets window.pretend before or while the page runs: fail 'ERROR' (also a used-up quota), 'never' (no answer) or '' (works), and slow in ms.
{
  const pretend = window.pretend = { fail: '', slow: 0, calls: [], maps: [], ...window.pretend }
  class LatLng { constructor(lat, lng) { this.lat = lat; this.lng = lng } getLat() { return this.lat } getLng() { return this.lng } }
  const row = (id, place_name, address_name, category_name, lat, lng) => ({ id: String(id), place_name, address_name, road_address_name: '', phone: '', category_name, category_group_code: 'FD6', category_group_name: '음식점',
    place_url: 'http://place.map.kakao.com/' + id, x: String(lng), y: String(lat) })
  const stations = [row(1, '시청역 1호선', '서울 가상구 견본동 1', '교통,수송 > 지하철,전철', 37.565, 126.977), row(2, '시청역 대전1호선', '대전 서구 둔산동 1', '교통,수송 > 지하철,전철', 36.3595, 127.3848)]
  const regions = [['대전 서구 둔산동', 36.352, 127.378], ['대전 서구 둔산1동', 36.353, 127.379], ['서울 마포구 망원동', 37.556, 126.902]]
  const kinds = ['음식점 > 한식 > 육류,고기 > 족발,보쌈', '음식점 > 한식 > 찌개,전골', '음식점 > 중식 > 중국요리', '음식점 > 분식', '음식점 > 일식 > 초밥,롤']
  // 33 restaurants around every centre, up to 600 metres away. Number 2, 3 and 4 share one building.
  const food = (lat, lng) => Array.from({ length: 33 }, (_, i) => {
    const step = i > 0 && i < 4 ? 1 : i, side = i % 4
    return { ...row(1000 + i, '견본식당 ' + (i + 1), (lat > 37 ? '서울 마포구 망원동 ' : '대전 서구 둔산동 ') + (step + 1), kinds[i % 5], lat + (side < 2 || step === 1 ? 1 : -1) * (step + 1) * .00011, lng + (side % 2 && step !== 1 ? 1 : -1) * (step + 1) * .00014), distance: String(17 * (step + 1)) }
  })
  function answer(call, all, done, { page = 1, size = 15 } = {}) {
    pretend.calls.push(call)
    if (pretend.fail === 'never') return
    const { fail } = pretend
    setTimeout(() => {
      if (fail) return done([], 'ERROR')
      const rows = all.slice((page - 1) * size, page * size)
      done(rows, rows.length ? 'OK' : 'ZERO_RESULT', { hasNextPage: all.length > page * size })
    }, pretend.slow)
  }
  class Overlay {
    constructor({ map, content, position, clickable }) {
      this.box = document.createElement('div'); this.position = position; this.clickable = clickable
      this.box.style.cssText = 'position:absolute;white-space:nowrap;z-index:0;transform:translate(-50%,-50%)'
      this.box.append(content); this.setMap(map)
    }
    setMap(map) { this.map?.overlays.delete(this); this.map = map; if (map) { map.overlays.add(this); map.box.append(this.box); map.place() } else this.box.remove() }
    setZIndex(z) { this.box.style.zIndex = z }
  }
  class Bounds { points = []; extend(p) { this.points.push(p) } }
  class Map_ {
    overlays = new Set()
    constructor(box, options) { this.box = box; this.options = options; this.center = options.center; this.level = options.level; pretend.maps.push(this); box.style.position = 'relative'; box.style.overflow = 'hidden'
      // Kakao's own mark, as the real page draws it. It must stay in view.
      box.insertAdjacentHTML('beforeend', '<div style="position:absolute;z-index:1;margin:0 6px;height:19px;left:0;bottom:0"><div style="margin:0 4px;float:left"><a target="_blank" href="http://map.kakao.com/" style="float:left;width:32px;height:10px"><img alt="Kakao 맵으로 이동(새창열림)" src="data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=" style="float:left;width:32px;height:10px"></a></div></div>') }
    getCenter() { return this.center } getLevel() { return this.level }
    setLevel(level) { const old = this.level; this.level = Math.max(1, Math.min(14, level)); this.place(); if (old !== this.level) this.zoom_changed?.() }
    setBounds({ points }, top = 32, right = 32, bottom = 32, left = 32) {
      const mid = f => (Math.min(...points.map(f)) + Math.max(...points.map(f))) / 2
      this.center = new LatLng(mid(p => p.lat), mid(p => p.lng)); this.fitted = points.length
      let level = 1
      while (level < 14 && points.some(p => { const [x, y] = this.offset(p, level); return Math.abs(x) > (this.box.clientWidth - left - right) / 2 || Math.abs(y) > (this.box.clientHeight - top - bottom) / 2 })) level++
      const metres = 2 ** (level - 3)
      this.center = new LatLng(this.center.lat + (top - bottom) / 2 * metres / 111_000, this.center.lng + (right - left) / 2 * metres / 89_000)
      this.setLevel(level); this.place()
    }
    /** Pixels from the middle. Level 3 is one metre to a pixel. */
    offset(p, level = this.level) { return [(p.lng - this.center.lng) * 89_000 / 2 ** (level - 3), (this.center.lat - p.lat) * 111_000 / 2 ** (level - 3)] }
    place() { for (const o of this.overlays) { const [x, y] = this.offset(o.position); o.box.style.left = this.box.clientWidth / 2 + x + 'px'; o.box.style.top = this.box.clientHeight / 2 + y + 'px' } }
    drag(lat, lng) { this.center = new LatLng(this.center.lat + lat, this.center.lng + lng); this.place(); this.dragend?.() }
  }
  const services = {
    Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT', ERROR: 'ERROR' }, SortBy: { ACCURACY: 'accuracy', DISTANCE: 'distance' },
    Places: class {
      keywordSearch(text, done, options) { answer('word ' + text + (options.category_group_code ? ' ' + options.category_group_code : ''), stations.filter(r => r.place_name.includes(text)), done, options) }
      categorySearch(code, done, options) {
        const { lat, lng } = options.location
        answer([code, lat.toFixed(4), lng.toFixed(4), options.radius, options.sort, options.page].join(' '), pretend.empty ? [] : food(lat, lng), done, options)
      }
    },
    Geocoder: class { addressSearch(text, done, options) { answer('address ' + text, regions.filter(([name]) => text.split(' ').every(word => name.includes(word))).map(([address_name, y, x]) => ({ address_name, address_type: 'REGION', x: String(x), y: String(y) })), done, options) } },
  }
  // The real one fills the object that is already there.
  const { maps } = window.kakao ??= { maps: {} }
  maps.load = ready => setTimeout(() => {
    Object.assign(maps, { LatLng, LatLngBounds: Bounds, Map: Map_, CustomOverlay: Overlay, services, event: { addListener: (map, name, call) => { map[name] = call } } })
    ready()
  }, 20)
}
