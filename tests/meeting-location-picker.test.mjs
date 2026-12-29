import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeManualPin, makePlaceLink, pinFromMapEvent, queryPlaceLinks, transientPlaceCandidates } from '../src/features/maps/meetingLocationSearch.ts'
import { buildMeetingLinkFromRestaurant } from '../src/features/restaurants/categoryMap.ts'
import { querySampleRestaurants, sampleRestaurantPrefillById, SEOUL_DISTRICTS } from '../src/features/restaurants/sampleRestaurants.ts'

const providerPlace = {
  id: '123456',
  place_name: '카카오 검색 장소 결과',
  address_name: '카카오 응답 주소',
  road_address_name: '카카오 응답 도로명',
  category_name: '음식점',
  x: '126.978',
  y: '37.5665',
  place_url: 'https://place.map.kakao.com/123456',
  phone: '0000',
  distance: '320',
}

test('manual pins retain only independently selected finite coordinates, without address/ID', () => {
  assert.deepEqual(makeManualPin(37.123456789, 127.987654321), {
    provider: 'kakao', kind: 'manual-pin', lat: 37.123456789, lng: 127.987654321,
  })
  assert.deepEqual(pinFromMapEvent({ latLng: { getLat: () => 37.5, getLng: () => 127.25 } }),
    { provider: 'kakao', kind: 'manual-pin', lat: 37.5, lng: 127.25 })
  assert.equal(pinFromMapEvent(null), null)
  assert.equal(pinFromMapEvent({ latLng: {} }), null)
  for (const [lat, lng] of [[NaN, 127], [Infinity, 127], [91, 127], [37, -181]]) {
    assert.equal(makeManualPin(lat, lng), null)
  }
})

test('transient search rows discard provider coordinates, raw payload and URLs; confirm retains only numeric ID', () => {
  const candidates = transientPlaceCandidates([null, undefined, {}, providerPlace, providerPlace, { ...providerPlace, id: 'bad-id' }])
  assert.deepEqual(candidates, [{
    placeId: '123456',
    name: providerPlace.place_name,
    address: providerPlace.road_address_name,
  }])
  assert.deepEqual(makePlaceLink(candidates[0].placeId), { provider: 'kakao', kind: 'place-link', placeId: '123456' })
  for (const id of ['bad-id', 'https://evil.test', '1'.repeat(65), ' 123 ', 'sample-gn-1']) {
    assert.equal(makePlaceLink(id), null)
  }
})

function fakeSdk(handler) {
  return {
    services: {
      Places: class { keywordSearch(keyword, callback) { handler(keyword, callback) } },
      Status: { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT', ERROR: 'ERROR' },
    },
  }
}

test('place search handles success, no results, errors and malformed entries without hanging', async () => {
  const abort = new AbortController()
  const ok = fakeSdk((keyword, callback) => {
    assert.equal(keyword, '강남역')
    callback([null, providerPlace], 'OK')
  })
  assert.equal((await queryPlaceLinks(ok, ' 강남역 ', abort.signal, 300)).length, 1)
  assert.deepEqual(await queryPlaceLinks(fakeSdk((_, cb) => cb([], 'ZERO_RESULT')), '없는 장소', abort.signal), [])
  await assert.rejects(queryPlaceLinks(fakeSdk((_, cb) => cb([], 'ERROR')), '장소', abort.signal))
  const badRow = { get id() { throw new Error('invalid response') } }
  await assert.rejects(queryPlaceLinks(fakeSdk((_, cb) => cb([badRow], 'OK')), '장소', abort.signal, 300), /응답/)
})

test('aborted requests and timeouts reject even if late search answers arrive', async () => {
  let callback
  const old = new AbortController()
  const pending = queryPlaceLinks(fakeSdk((_, cb) => { callback = cb }), '이전 장소', old.signal, 500)
  old.abort()
  callback([providerPlace], 'OK')
  await assert.rejects(pending, { name: 'AbortError' })

  const now = new AbortController()
  const result = await queryPlaceLinks(fakeSdk((_, cb) => cb([{ ...providerPlace, id: '2345' }], 'OK')), '새 장소', now.signal)
  assert.equal(result[0].placeId, '2345')
  let late
  const slow = queryPlaceLinks(fakeSdk((_, cb) => { late = cb }), '느린 장소', now.signal, 20)
  await assert.rejects(slow, /시간/)
  late([providerPlace], 'OK')
})

test('restaurant meeting handoff serializes only ID or fixed sample reference', () => {
  const item = querySampleRestaurants({ centerLat: SEOUL_DISTRICTS[0].lat, centerLng: SEOUL_DISTRICTS[0].lng })[0]
  assert.equal(buildMeetingLinkFromRestaurant({ ...item, id: '123456' }, 'kakao'),
    '/meetings/new?from=restaurant&placeId=123456')
  assert.equal(buildMeetingLinkFromRestaurant({ ...item, id: 'evil' }, 'kakao'), '/meetings/new?from=restaurant')
  assert.equal(buildMeetingLinkFromRestaurant(item, 'kakao'), '/meetings/new?from=restaurant')
  assert.equal(buildMeetingLinkFromRestaurant(item, 'sample'),
    '/meetings/new?from=restaurant&sampleId=' + item.id)
  assert.deepEqual(Object.keys(sampleRestaurantPrefillById(item.id)).sort(),
    ['category', 'highlight', 'name', 'region', 'roadAddress'])
  assert.equal(sampleRestaurantPrefillById('sample-fake-1'), null)
})
