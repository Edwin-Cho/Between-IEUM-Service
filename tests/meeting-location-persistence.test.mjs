import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { parseMeetingLocationPin, validateMeetingLocationPin, sameMeetingLocationPin } from '../src/features/meetings/meetingLocationPin.ts'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'

const manual = { provider: 'kakao', kind: 'manual-pin', lat: 37.5, lng: 127 }
const link = { provider: 'kakao', kind: 'place-link', placeId: '123456789' }
const draft = { title: 'Synthetic fixture', menuCategory: '기타', location: 'User-authored fixture venue',
  meetAt: new Date(Date.now()+86_400_000).toISOString(), maxParticipants: 3, description: 'Fixture' }

test('pin codec allows only independent manual coordinates or a link-only digit ID', () => {
  assert.deepEqual(parseMeetingLocationPin(manual), manual)
  assert.deepEqual(validateMeetingLocationPin(link), link)
  assert.equal(parseMeetingLocationPin(null), null)
  assert.equal(validateMeetingLocationPin(undefined), null)
  assert.equal(sameMeetingLocationPin({ lng:127, lat:37.5, kind:'manual-pin', provider:'kakao' }, manual), true)
  for (const malformed of [
    { ...manual, lat: NaN }, { ...manual, lng: Infinity }, { ...manual, lat: -91 },
    { ...manual, lng: 181 }, { ...manual, lat: '37' }, { ...manual, lat: null },
    { ...manual, name: 'Raw provider result' }, { ...manual, placeId: '123' },
    { ...link, lat: 37 }, { ...link, address: 'Raw provider result' }, { ...link, url: 'https://example.invalid' },
    { ...link, placeId: 123 }, { ...link, placeId: '' }, { ...link, placeId: '123\n' },
    { ...link, placeId: 'a' }, { ...link, placeId: '1'.repeat(65) }, { ...link, provider: 'other' }, {}, [],
  ]) {
    assert.equal(parseMeetingLocationPin(malformed), null)
    assert.throws(() => validateMeetingLocationPin(malformed))
  }
})

class MemoryStorage {
  #items = new Map()
  get length() { return this.#items.size }
  key(index) { return [...this.#items.keys()][index] ?? null }
  getItem(key) { return this.#items.get(key) ?? null }
  setItem(key, value) { this.#items.set(key, String(value)) }
  removeItem(key) { this.#items.delete(key) }
}
const originals = new Map()
let local
beforeEach(() => {
  local = new MemoryStorage()
  for (const [name, value] of Object.entries({ localStorage: local, sessionStorage: new MemoryStorage(), window: new EventTarget() })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  }
})
afterEach(() => {
  for (const [name, desc] of originals) {
    if (desc) Object.defineProperty(globalThis, name, desc)
    else delete globalThis[name]
  }
})
test('mock persists manual pin/link, keeps legacy text, and clears stale references', async () => {
  const repos = createMockRepositories()
  const host = await repos.auth.signInDemo()
  assert.equal((await repos.meetings.getById('meeting-3')).locationPin, null)
  const created = await repos.meetings.create(host.id, { ...draft, locationPin: manual })
  assert.deepEqual((await createMockRepositories().meetings.getById(created.id)).locationPin, manual)
  assert.deepEqual((await repos.meetings.update(created.id, { ...draft, title: 'New title' })).locationPin, manual)
  assert.equal((await repos.meetings.update(created.id, { ...draft, location: 'Changed text without pin' })).locationPin, null)
  assert.deepEqual((await repos.meetings.update(created.id, { ...draft, locationPin: link })).locationPin, link)
  assert.equal((await repos.meetings.update(created.id, { ...draft, location: 'Changed text with same link', locationPin: link })).locationPin, null)
  assert.deepEqual((await repos.meetings.update(created.id, { ...draft, locationPin: manual })).locationPin, manual)
  assert.equal((await repos.meetings.update(created.id, { ...draft, locationPin: null })).locationPin, null)
  assert.equal((await repos.meetings.create(host.id, draft)).locationPin, null)
  const saved = JSON.parse(local.getItem('ieum.mock.db.v1'))
  const item = saved.meetings.find(x => x.id === created.id)
  item.locationPin = { ...link, name: 'Old raw provider data' }
  local.setItem('ieum.mock.db.v1', JSON.stringify(saved))
  assert.equal((await repos.meetings.getById(created.id)).locationPin, null)
  assert.equal(JSON.parse(local.getItem('ieum.mock.db.v1')).meetings.find(x => x.id === created.id).locationPin, null)
})
test('mock write rejects non-host, forged host, and raw provider result metadata', async () => {
  const repos = createMockRepositories()
  const host = await repos.auth.signInDemo()
  const created = await repos.meetings.create(host.id, { ...draft, locationPin: manual })
  await assert.rejects(repos.meetings.create('user-jiwoo', draft))
  await assert.rejects(repos.meetings.update(created.id, { ...draft, locationPin: { ...link, address: 'Raw result' } }))
  local.setItem('ieum.mock.currentUserId', 'user-jiwoo')
  await assert.rejects(repos.meetings.update(created.id, { ...draft, locationPin: null }))
  assert.deepEqual((await repos.meetings.getById(created.id)).locationPin, manual)
})
test('Supabase adapter marshals only validated pin, preserves omission, and maps legacy DB rows to null', async () => {
  const writes = []
  let row = { id:'fixture-id', host_id:'test-host', title:draft.title, menu_category:draft.menuCategory,
    location:draft.location, meet_at:draft.meetAt, max_participants:draft.maxParticipants,
    status:'OPEN', description:draft.description, estimated_cost:null, created_at:new Date().toISOString() }
  const query = {
    insert(patch) { writes.push(patch); row = { ...row, ...patch }; return this },
    update(patch) { writes.push(patch); row = { ...row, ...patch }; return this },
    eq() { return this }, select() { return this },
    async single() { return { data: row, error: null } },
    async maybeSingle() { return { data: row, error: null } },
  }
  const repos = createSupabaseRepositories({ from(table) {
    if (table === 'meetings') return query
    if (table === 'meeting_participants') return { select() { return this }, eq() { return this },
      async in() { return { data: [], error: null } } }
    throw new Error('Unexpected table: '+table)
  } })
  assert.equal((await repos.meetings.getById(row.id)).locationPin, null)
  assert.deepEqual((await repos.meetings.create('test-host', { ...draft, locationPin: manual })).locationPin, manual)
  assert.deepEqual(writes.at(-1).location_pin, manual)
  assert.deepEqual((await repos.meetings.update(row.id, { ...draft, locationPin: link })).locationPin, link)
  assert.deepEqual(writes.at(-1).location_pin, link)
  await repos.meetings.update(row.id, draft)
  assert.equal(Object.hasOwn(writes.at(-1), 'location_pin'), false)
  assert.equal((await repos.meetings.update(row.id, { ...draft, locationPin: null })).locationPin, null)
  assert.equal(writes.at(-1).location_pin, null)
  const before = writes.length
  await assert.rejects(repos.meetings.create('test-host', { ...draft, locationPin: { ...link, lat: 35 } }))
  assert.equal(writes.length, before)
  row.location_pin = { ...link, address: 'Legacy forbidden data' }
  assert.equal((await repos.meetings.getById(row.id)).locationPin, null)
})
