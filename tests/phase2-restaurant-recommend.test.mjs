import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MENU_CATEGORIES } from '../src/types/domain.ts'
import { prefillFromSearchParams } from '../src/features/meetings/meetingFormModel.ts'
import { MENU_CATALOG, filterMenuCandidates } from '../src/features/recommend/menuCatalog.ts'
import { querySampleRestaurants, SEOUL_DISTRICTS } from '../src/features/restaurants/sampleRestaurants.ts'
import {
  SEARCH_RADIUS_METERS,
  buildMeetingLinkFromRestaurant,
  mapKakaoCategory,
  normalizeKakaoPlaceUrl,
} from '../src/features/restaurants/categoryMap.ts'
import { loadKakaoMapsSdk } from '../src/features/restaurants/kakaoMapLoader.ts'

test('sample restaurant searches stay within 1.5km even for a GPS position outside Seoul', () => {
  assert.deepEqual(querySampleRestaurants({ centerLat: 35.1796, centerLng: 129.0756 }), [])
  for (const d of SEOUL_DISTRICTS) {
    const items = querySampleRestaurants({ centerLat: d.lat, centerLng: d.lng, districtId: d.id })
    assert.ok(items.length > 0)
    assert.ok(items.every((item) => item.distanceMeters <= SEARCH_RADIUS_METERS))
  }
})

test('restaurant classification prioritizes leaf categories and cuisines', () => {
  assert.equal(mapKakaoCategory('음식점 > 한식 > 육류,고기 > 족발,보쌈'), '보쌈')
  assert.equal(mapKakaoCategory('음식점 > 중식 > 마라탕'), '중식')
  assert.equal(mapKakaoCategory('음식점 > 일식 > 나베'), '전골') // specialist leaf category
  assert.equal(mapKakaoCategory('음식점 > 한식 > 육류,고기', '마늘보쌈'), '보쌈')
  assert.equal(mapKakaoCategory('음식점 > 양식 > 파스타'), '양식')
})

test('place URLs require trusted Kakao hosts and HTTP(S); legacy HTTP is upgraded', () => {
  assert.equal(normalizeKakaoPlaceUrl('http://place.map.kakao.com/123'), 'https://place.map.kakao.com/123')
  assert.equal(normalizeKakaoPlaceUrl('https://map.kakao.com/link/search/test'), 'https://map.kakao.com/link/search/test')
  for (const url of [
    'javascript:alert(1)', '//map.kakao.com', 'https://map.kakao.com.evil.test',
    'https://evil.test@map.kakao.com/123', 'https://map.kakao.com:444/test',
    'https://evil.test/?host=map.kakao.com', 'data:text/html,test',
  ]) assert.equal(normalizeKakaoPlaceUrl(url), null, url)

  const item = querySampleRestaurants({ centerLat: SEOUL_DISTRICTS[0].lat, centerLng: SEOUL_DISTRICTS[0].lng })[0]
  const query = new URLSearchParams(buildMeetingLinkFromRestaurant({ ...item, placeUrl: 'https://evil.test' }, 'sample').split('?')[1])
  assert.deepEqual([...query.entries()], [['from', 'restaurant'], ['sampleId', item.id]])
  const prefill = prefillFromSearchParams(query, { allowSample: true })
  assert.ok(!prefill.values.description.includes('evil.test'))
  assert.ok(prefill.values.description.includes('샘플'))
  assert.equal(prefill.restaurantPlaceId, undefined)
})

test('budget cap is respected in strict and relaxed recommendation pools', () => {
  for (const mealTime of ['ANY', 'LUNCH', 'DINNER', 'LATE_NIGHT']) {
    for (const partySize of ['2', '3-4', '5+']) {
      for (const excludedCategories of [[], ...MENU_CATEGORIES.map(cat => MENU_CATEGORIES.filter(c => c !== cat))]) {
        const pool = filterMenuCandidates({ mealTime, partySize, budget: 'UNDER_15K', excludedCategories })
        for (const item of pool.candidates) {
          const costs = [...item.costRange.matchAll(/\d{1,2},\d{3}/g)].map(m => Number(m[0].replace(',', '')))
          assert.ok(costs.length > 0)
          assert.ok(Math.max(...costs) <= 15_000, item.id)
          assert.ok(!excludedCategories.includes(item.category))
        }
      }
    }
  }
  const result = filterMenuCandidates({
    mealTime: 'LATE_NIGHT', partySize: '5+', budget: 'UNDER_15K',
    excludedCategories: MENU_CATEGORIES.filter(c => c !== '양식'),
  })
  assert.deepEqual(result.candidates, [])
  assert.equal(result.relaxed, false)
  assert.ok(MENU_CATALOG.length > 10)
})

test('Kakao loader recovers from script errors and times out incomplete initialization', async () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document')
  let currentTag = null
  let attempts = 0
  const fakeWindow = { setTimeout, clearTimeout }
  class FakeScript extends EventTarget {
    remove() { if (currentTag === this) currentTag = null }
  }
  const maps = { services: {}, Map: class {}, LatLng: class {}, load: cb => cb() }
  const fakeDocument = {
    getElementById: () => currentTag,
    createElement: () => new FakeScript(),
    head: {
      appendChild(tag) {
        currentTag = tag
        attempts++
        const attempt = attempts
        if (attempt === 1) setTimeout(() => tag.dispatchEvent(new Event('error')), 0)
        if (attempt === 2) {
          fakeWindow.kakao = { maps: { ...maps, load: () => {} } }
          setTimeout(() => tag.dispatchEvent(new Event('load')), 0)
        }
        if (attempt === 3) {
          fakeWindow.kakao = { maps }
          setTimeout(() => tag.dispatchEvent(new Event('load')), 0)
        }
      },
    },
  }
  Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true })
  Object.defineProperty(globalThis, 'document', { value: fakeDocument, configurable: true })
  try {
    await assert.rejects(loadKakaoMapsSdk('fake-test-key', 100), /failed/)
    assert.equal(currentTag, null)
    await assert.rejects(loadKakaoMapsSdk('fake-test-key', 30), /timed out/)
    assert.equal(currentTag, null)
    assert.equal(await loadKakaoMapsSdk('fake-test-key', 100), maps)
    assert.equal(await loadKakaoMapsSdk('fake-test-key', 100), maps)
    assert.equal(attempts, 3)
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow)
    else delete globalThis.window
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument)
    else delete globalThis.document
  }
})
