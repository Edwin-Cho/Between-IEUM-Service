import test from 'node:test'
import assert from 'node:assert/strict'
import rows from '../src/features/regions/regions.generated.json' with { type: 'json' }
import { findRegionByCode, findRegionByName, searchRegions } from '../src/features/regions/regionCatalog.ts'

test('snapshot only contains distinct official district/neighborhood codes, including county and 읍·면', () => {
  assert.equal(rows.length, 5336)
  assert.equal(new Set(rows.map(([code]) => code.slice(0, 2))).size, 16)
  assert.equal(new Set(rows.map(([code]) => code)).size, rows.length)
  assert.equal(new Set(rows.map(([, name]) => name)).size, rows.length)
  assert.equal(rows.filter(([code]) => code.endsWith('00000')).length, 269)
  for (const [code, name] of rows) {
    assert.match(code, /^[0-9]{8}00$/)
    assert.ok(!code.endsWith('00000000'))
    assert.deepEqual(findRegionByName(name), findRegionByCode(code))
    assert.equal(findRegionByName(name)?.code, code)
    assert.equal(name, name.trim().replace(/\s+/g, ' '))
  }
  assert.equal(findRegionByCode('3611000000')?.name, '세종특별자치시')
  assert.equal(findRegionByCode('2829000000')?.name, '인천광역시 검단구')
  assert.equal(findRegionByName('경기도 여주시 대신면')?.level, 'neighborhood')
  assert.ok(rows.some(([c, n]) => c.startsWith('12') && n.startsWith('전남광주통합특별시 ')))
  for (const ending of ['군', '읍']) assert.ok(rows.some(([,name]) => name.endsWith(ending)))
})

test('legacy canonical/shortened province paths match exactly and do not guess same-name districts', () => {
  assert.equal(findRegionByName('서울  강남구')?.code, '1168000000')
  assert.equal(findRegionByName('서울 서대문구')?.code, '1141000000')
  assert.equal(findRegionByName('경기 성남시 분당구')?.code, '4113500000')
  for (const query of ['역삼역 2번 출구','중구','서울 강남','경기 분당구','가상의구', '']) assert.equal(findRegionByName(query), null)
  for (const code of ['1100000000','2900000000','9999999999','11680','']) assert.equal(findRegionByCode(code), null)
})

test('search ranks exact region before child/same-leaf matches, no street/location auth data', () => {
  assert.equal(searchRegions('강남구')[0].name, '서울특별시 강남구')
  assert.equal(searchRegions('서울 강남구')[0].name, '서울특별시 강남구')
  assert.ok(searchRegions('서울강남구역삼동').some(row => row.name === '서울특별시 강남구 역삼동'))
  assert.ok(searchRegions('경기 성남 분당 정자').some(row => row.name === '경기도 성남시 분당구 정자동'))
  const repeated = searchRegions('중구').filter(row => row.name.endsWith(' 중구'))
  assert.ok(repeated.length >= 3)
  assert.equal(new Set(repeated.map(r => r.code)).size, repeated.length)
  assert.deepEqual(searchRegions('없는도 없는시 없는동'), [])
  assert.equal(searchRegions('구', 2).length, 2)
  assert.ok(searchRegions('구', 999).length <= 60)
  assert.deepEqual(searchRegions('구', -1), [])
  assert.equal(searchRegions('').length, 16)
})
