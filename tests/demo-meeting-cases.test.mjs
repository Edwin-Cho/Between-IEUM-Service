import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDemoMeetingCases, filterDemoMeetingCases, DEMO_MEETING_CASE_COUNT } from '../src/mocks/demoMeetingCases.ts'
import { MENU_CATEGORIES } from '../src/types/domain.ts'
import { MENU_CATALOG } from '../src/features/recommend/menuCatalog.ts'
import { menuSetPhotoUrl } from '../src/features/recommend/menuSetPhotos.ts'
import { findRegionByCode } from '../src/features/regions/regionCatalog.ts'
import { localDayKey } from '../src/features/discovery/calendarModel.ts'

const now = new Date(2026, 11, 31, 23, 50)
const rows = createDemoMeetingCases(now)
const countDistinct = (items, get) => new Set(items.map(get)).size

test('100 fictional meetings: stable namespaced IDs, independent snapshots, 25 verified neighborhoods, all categories and statuses', () => {
  assert.equal(DEMO_MEETING_CASE_COUNT, 100)
  assert.equal(rows.length, 100)
  for (const key of ['title', 'id']) assert.equal(countDistinct(rows, r => r[key]), 100)
  assert.deepEqual(rows, createDemoMeetingCases(new Date(2026, 11, 31, 0, 1).getTime()))
  const edited = createDemoMeetingCases(now); edited[0].title = 'changed'
  assert.notEqual(rows[0].title, edited[0].title)
  const later = createDemoMeetingCases(new Date(2027, 0, 1))
  assert.deepEqual(rows.map(r => r.id), later.map(r => r.id))
  assert.equal(countDistinct(rows, r => r.regionCode), 25)
  assert.deepEqual(new Set(rows.map(r => r.menuCategory)), new Set(MENU_CATEGORIES))
  assert.equal(rows.filter(r => r.status === 'OPEN').length, 80)
  assert.equal(rows.filter(r => r.status === 'FULL').length, 20)
  assert.equal(countDistinct(rows, r => localDayKey(new Date(r.meetAt))), 21)
  for (const row of rows) {
    assert.match(row.id, /^demo-case-\d{3}$/)
    assert.match(row.hostId, /^example-host-\d{3}$/)
    const official = findRegionByCode(row.regionCode)
    assert.equal(official.level, 'neighborhood')
    assert.equal(row.location, official.name + ' · 가상 모임 장소')
    assert.match(row.description, /가상 사례/)
    assert.ok(!row.locationPin && !row.menuPhotoPath)
    assert.ok(Date.parse(row.createdAt) < +now && +now < Date.parse(row.meetAt))
    assert.equal(row.confirmedCount + 1 === row.maxParticipants, row.status === 'FULL')
    assert.ok(row.confirmedCount >= 0 && row.maxParticipants >= 2 && row.confirmedCount < row.maxParticipants)
    assert.ok(row.estimatedCost !== null && row.estimatedCost > 0)
  }
  for (const code of new Set(rows.map(r => r.regionCode))) assert.ok(rows.some(r => r.regionCode === code && r.status === 'OPEN'))
})

test('all images are existing exact-dish bundled WebP files, with no remote location or profile references', () => {
  assert.equal(countDistinct(rows, m => m.menuPhotoUrl), 16)
  for (const m of rows) {
    const match = MENU_CATALOG.find(it => it.dishName === m.menuName)
    assert.equal(match.category, m.menuCategory)
    assert.equal(m.menuPhotoUrl, menuSetPhotoUrl(match.id))
    assert.match(m.menuPhotoUrl, /^\/demo-media\/menu-sets\/[a-z0-9-]+\.webp$/)
    const bytes = readFileSync(new URL('../public' + m.menuPhotoUrl, import.meta.url))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
  }
})

test('gallery uses public status, day, official region hierarchy and combined filters without mutating the input', () => {
  const originalIds = rows.map(row => row.id)
  const example = rows.find(row => row.status === 'OPEN' && row.location.startsWith('서울특별시 성동구'))
  const filters = { location: '서울 성동구', status: 'OPEN', menuCategory: example.menuCategory,
    date: localDayKey(new Date(example.meetAt)), query: example.menuName }
  const selection = filterDemoMeetingCases(rows, filters, now)
  assert.deepEqual(selection.map(row => row.id), [example.id])
  assert.deepEqual(filterDemoMeetingCases(rows, { ...filters, location: '부산 중구' }, now), [])
  assert.deepEqual(filterDemoMeetingCases(rows, { query: '존재하지않는음식' }, now), [])
  assert.deepEqual(filterDemoMeetingCases(rows, { status: 'CLOSED' }, now), [])
  const open = filterDemoMeetingCases(rows, { status: 'OPEN' }, now)
  assert.equal(open.length, 80)
  assert.deepEqual(open.map(row => row.meetAt), open.map(row => row.meetAt).sort())
  assert.deepEqual(filterDemoMeetingCases(rows, {}, new Date(2027, 1, 1)), [])
  const filled = { ...example, confirmedCount: example.maxParticipants - 1 }
  assert.equal(filterDemoMeetingCases([filled], { status: 'FULL' }, now)[0].status, 'FULL')
  assert.equal(filled.status, 'OPEN')
  assert.deepEqual(rows.map(row => row.id), originalIds)
})