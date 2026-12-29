import test from 'node:test'
import assert from 'node:assert/strict'
import { getLegacyLocationSearchLink, getMeetingLocationLinks, meetingLocationQuery } from '../src/features/maps/meetingLocationLinks.ts'
import { findExactLivePlace } from '../src/features/maps/livePlacePreview.ts'

test('manual pin uses the original saved latitude/longitude in both official URLs', () => {
  const pin = { provider: 'kakao', kind: 'manual-pin', lat: 37.3952969470752, lng: 127.110449292622 }
  const links = getMeetingLocationLinks(pin)
  assert.equal(links.map, 'https://map.kakao.com/link/map/37.3952969470752,127.110449292622')
  assert.equal(links.directions, 'https://map.kakao.com/link/to/' + encodeURIComponent('모임 장소') + ',37.3952969470752,127.110449292622')
})

test('saved place link uses only the exact place ID, not any mutable cached map response', () => {
  const pin = { provider: 'kakao', kind: 'place-link', placeId: '18577297' }
  assert.deepEqual(getMeetingLocationLinks(pin), {
    map: 'https://map.kakao.com/link/map/18577297',
    directions: 'https://map.kakao.com/link/to/18577297',
  })
  for (const invalid of [
    null,
    { ...pin, placeId: '../redirect?u=evil.test' },
    { ...pin, lat: 37.5, lng: 127 },
    { ...pin, placeId: 18577297 },
    { provider: 'kakao', kind: 'manual-pin', lat: 91, lng: 127 },
    { provider: 'other', kind: 'manual-pin', lat: 37, lng: 127 },
  ]) assert.equal(getMeetingLocationLinks(invalid), null)
})

test('legacy location search never constructs a pin and encodes authored text as path data', () => {
  const location = '서울 강남 · 식당 / 1층?& #테스트'
  const query = '서울 강남 식당 / 1층?& #테스트'
  assert.equal(meetingLocationQuery(location), query)
  const parsed = new URL(getLegacyLocationSearchLink(location))
  assert.equal(parsed.origin, 'https://map.kakao.com')
  assert.equal(parsed.pathname, '/link/search/' + encodeURIComponent(query))
  assert.equal(parsed.search, '')
  assert.equal(parsed.hash, '')
  assert.equal(getLegacyLocationSearchLink(' '), null)
  assert.equal(getLegacyLocationSearchLink('..'), null)
  assert.equal(getLegacyLocationSearchLink('\uD800'), null)
})

test('live detail previews match exact string place ID only and discard all other provider metadata', () => {
  const decoy = { id: '10', x: '127.12', y: '37.61', place_name: '동일 이름', address_name: '같은 주소' }
  const match = { id: '100', x: '127.110449292622', y: '37.3952969470752', place_name: '<img src=x onerror=alert(1)>',
    road_address_name: '도로명 주소', address_name: '지번 주소', place_url: 'https://external.test', phone: '000' }
  assert.equal(findExactLivePlace([decoy], '100'), null)
  assert.equal(findExactLivePlace([{ ...match, id: 100 }], '100'), null)
  assert.deepEqual(findExactLivePlace([decoy, match], '100'), {
    lat: 37.3952969470752, lng: 127.110449292622,
    name: '<img src=x onerror=alert(1)>', address: '도로명 주소',
  })
  // The returned name is displayed through React text only, never HTML.
  for (const badX of ['', ' ', '181', 'Infinity', '0x10', 127.1]) {
    assert.equal(findExactLivePlace([{ ...match, x: badX }], '100'), null)
  }
})
