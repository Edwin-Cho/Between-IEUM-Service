import { test } from 'node:test'
import assert from 'node:assert/strict'
import { insightRegion, meetingInsightSnapshot, DEFAULT_MEETING_INSIGHT_FILTERS as defaults } from '../src/features/analytics/meetingInsights.ts'
import { findRegionByName } from '../src/features/regions/regionCatalog.ts'

const region = findRegionByName('서울 강남구')
const now = Date.parse('2026-12-29T14:59:59Z') // 23:59:59 KST
const source = { menuCategory: '한식', regionCode: region.code, location: '주소 상세 비표시', maxParticipants: 5, confirmedCount: 2, status: 'OPEN' }
const m = (meetAt, extra = {}) => ({...source, meetAt, ...extra})
const rows = [
  m('2026-12-29T14:59:59.500Z'), m('2026-12-29T15:00:00Z', {confirmedCount:4}),
  m('2027-01-04T14:59:59Z',{status:'CLOSED'}), m('2027-01-04T15:00:00Z',{menuCategory:'일식'}),
  m('2026-12-22T15:00:00Z'), m('2026-12-22T14:59:59Z'),
]
const subset = opts => meetingInsightSnapshot(rows, {...defaults, ...opts}, now)
test('insight calendar is Korea-local at midnight and both 7-day boundaries are exclusive at the far end', () => {
  assert.equal(subset({period:'today'}).rows.length, 1)
  assert.equal(subset({period:'next7'}).rows.length, 3)
  assert.equal(subset({period:'last7'}).rows.length, 2)
})
test('insight effective status, category, region and host-inclusive seats agree without private joins', () => {
  assert.deepEqual(subset({}).counts, { OPEN:2,FULL:1,CLOSED:3 })
  assert.equal(subset({}).seats, 4)
  const s = subset({period:'next7',status:'OPEN',category:'한식',region:region.name})
  assert.equal(s.rows.length, 1); assert.equal(s.seats,2); assert.deepEqual(s.rows,s.openRows)
  assert.equal(subset({status:'OPEN',category:'없는 메뉴'}).rows.length,0)
})
test('unknown legacy addresses are not surfaced as a region or guessed; province alias resolves exactly', () => {
  assert.equal(insightRegion({...source,regionCode:null, location:'서울 강남구 · 실제 주소 대신 예시'}), region.name)
  assert.equal(insightRegion({...source,regionCode:null, location:'민감한 개인 주소 123'}), '지역 미분류')
  assert.equal(insightRegion({...source,regionCode:null, location:'중구'}), '지역 미분류')
})
