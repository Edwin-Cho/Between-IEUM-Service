import { beforeEach, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { createSeedDatabase, DEMO_USER_ID } from '../src/mocks/seedData.ts'

const dbKey = 'ieum.mock.db.v1'
const activeUserKey = 'ieum.mock.currentUserId'
class MemoryStorage {
  #items = new Map()
  get length() { return this.#items.size }
  key(index) { return [...this.#items.keys()][index] ?? null }
  getItem(key) { return this.#items.get(key) ?? null }
  setItem(key, value) { this.#items.set(key, String(value)) }
  removeItem(key) { this.#items.delete(key) }
}
let local, repos
const originals = new Map()
beforeEach(() => {
  local = new MemoryStorage()
  for (const [name, value] of Object.entries({ localStorage: local, sessionStorage: new MemoryStorage(), window: new EventTarget() })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  }
  repos = createMockRepositories()
})
afterEach(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  }
})

test('chat activation counts real messages only; session funnel still counts telemetry', async () => {
  const db = createSeedDatabase()
  db.events = [{ ...db.events[0], eventName: 'chat_message_sent', properties: { meetingId: 'meeting-2' } }]
  local.setItem(dbKey, JSON.stringify(db))
  const result = await repos.analytics.getSummary()
  assert.equal(result.confirmedMatches, 3)
  assert.equal(result.chattedConfirmedMatches, 2) // rooms 3 and 8, not room 2
  assert.equal(result.eventCounts.chat_message_sent, 1)
  assert.equal(result.funnelSessions.find(item => item.event === 'chat_message_sent').sessions, 1)
})

test('editing the date of an explicitly closed meeting preserves closure', async () => {
  const db = createSeedDatabase()
  const closed = db.meetings.find(item => item.status === 'CLOSED')
  local.setItem(dbKey, JSON.stringify(db))
  local.setItem(activeUserKey, closed.hostId)
  const draft = { title: closed.title, meetAt: new Date(Date.now() + 86_400_000).toISOString(),
    menuCategory: closed.menuCategory, location: closed.location, maxParticipants: closed.maxParticipants,
    description: closed.description, estimatedCost: closed.estimatedCost }
  assert.equal((await repos.meetings.update(closed.id, draft)).status, 'CLOSED')
})

test('a member can post as themselves and read their room', async () => {
  const actor = await repos.auth.signInDemo()
  const posted = await repos.chat.sendMessage('meeting-3', actor.id, '  Test meal  ')
  assert.equal(posted.senderId, actor.id)
  assert.equal(posted.content, 'Test meal')
  const history = await repos.chat.listMessages('meeting-3')
  assert.equal(history.at(-1).id, posted.id)
})

test('a rejected sender mismatch leaves the room history unchanged', async () => {
  await repos.auth.signInDemo()
  const history = await repos.chat.listMessages('meeting-3')
  await assert.rejects(repos.chat.sendMessage('meeting-3', 'user-seoyeon', 'Invalid sender'))
  const after = await repos.chat.listMessages('meeting-3')
  assert.deepEqual(after, history)
})

test('the mock auth adapter never persists passwords on first run', async () => {
  assert.equal((await repos.auth.signInDemo()).id, DEMO_USER_ID)
  const saved = JSON.parse(local.getItem(dbKey))
  assert.ok(saved.users.length > 0)
  assert.ok(saved.users.every(user => !Object.hasOwn(user, 'password')))
})

test('batched chat previews skip quiet and pending rooms, deterministically breaking time ties', async () => {
  await repos.auth.signInDemo()
  const db = createSeedDatabase()
  const latest = { ...db.messages[0], createdAt: '2099-01-01T00:00:00Z' }
  db.messages.push({ ...latest, id: 'tie-z' }, { ...latest, id: 'tie-a' },
    { ...latest, id: 'pending', meetingId: 'meeting-5' })
  local.setItem(dbKey, JSON.stringify(db))
  const result = await repos.chat.listLastMessages(['meeting-3', 'meeting-7', 'meeting-5', 'meeting-8', 'meeting-3'])
  assert.deepEqual(Object.keys(result).sort(), ['meeting-3', 'meeting-8'])
  assert.equal(result['meeting-3'].id, 'tie-z')
  assert.equal(result['meeting-8'].id, 'msg-4')
})

test('profile and meeting batches omit unknown profiles and cancelled memberships', async () => {
  const db = createSeedDatabase()
  local.setItem(dbKey, JSON.stringify(db))
  const person = db.profiles.find(profile => profile.id === 'user-hyun')
  assert.deepEqual(await repos.auth.getNicknames([person.id, person.id, 'missing']), { [person.id]: person.nickname })
  const mine = await repos.meetings.listMine(person.id)
  assert.ok(mine.hosted.every(room => room.hostId === person.id))
  assert.deepEqual(mine.joined.map(room => room.id), ['meeting-3'])
  assert.deepEqual(mine.myStatus, { 'meeting-3': 'CONFIRMED' })
})

function storageChange(key) {
  globalThis.window.dispatchEvent(Object.assign(new Event('storage'), { storageArea: local, key }))
}

test('two-tab chat delivers only new room messages once and closes on sign-out', async () => {
  await repos.auth.signInDemo()
  const statuses = [], received = []
  const unsubscribe = repos.chat.subscribe('meeting-3', message => received.push(message.id), status => statuses.push(status))
  try {
    const own = await repos.chat.sendMessage('meeting-3', DEMO_USER_ID, 'Local reply')
    const snapshot = JSON.parse(local.getItem(dbKey))
    snapshot.messages.push({ ...own, id: 'remote-message', senderId: 'user-hyun' },
      { ...own, id: 'other-room', meetingId: 'meeting-7' })
    local.setItem(dbKey, JSON.stringify(snapshot))
    storageChange(dbKey)
    storageChange(dbKey)
    assert.deepEqual(received, [own.id, 'remote-message'])
    local.removeItem(activeUserKey)
    storageChange(activeUserKey)
    snapshot.messages.push({ ...own, id: 'after-signout' })
    local.setItem(dbKey, JSON.stringify(snapshot))
    storageChange(dbKey)
    assert.deepEqual(received, [own.id, 'remote-message'])
    assert.deepEqual(statuses, ['live', 'closed'])
  } finally {
    unsubscribe()
  }
})

test('a host must not act on a withdrawn application until the applicant reapplies', async () => {
  const original = (await repos.meetings.listParticipants('meeting-7')).find(row => row.id === 'part-4')
  await repos.auth.signInDemo()
  local.setItem(activeUserKey, 'user-minho')
  await repos.meetings.cancelJoin('meeting-7', 'user-minho')
  local.setItem(activeUserKey, DEMO_USER_ID)
  await assert.rejects(repos.meetings.setParticipantStatus('part-4', 'CONFIRMED'))
  await assert.rejects(repos.meetings.setParticipantStatus('part-4', 'CANCELLED'))
  local.setItem(activeUserKey, 'user-minho')
  const reapplied = await repos.meetings.requestJoin('meeting-7', 'user-minho')
  assert.equal(reapplied.status, 'PENDING')
  assert.notEqual(reapplied.joinedAt, original.joinedAt)
  local.setItem(activeUserKey, DEMO_USER_ID)
  await assert.rejects(repos.meetings.setParticipantStatus(original.id, 'CONFIRMED', original.joinedAt))
  assert.equal((await repos.meetings.setParticipantStatus(reapplied.id, 'CONFIRMED', reapplied.joinedAt)).status, 'CONFIRMED')
  assert.equal((await repos.meetings.getById('meeting-7')).status, 'FULL')
})

test('legacy and canonical meeting district names share the same home region filter', async () => {
  const db=createSeedDatabase()
  const old=db.meetings.find(m=>m.id==='meeting-1')
  assert.ok(old.location.startsWith('서울 강남구'))
  db.meetings.push({...old,id:'canonical-region-fixture',regionCode:'1168000000',location:'서울특별시 강남구 · 정식 장소'})
  local.setItem(dbKey,JSON.stringify(db))
  for(const name of ['서울 강남구','서울특별시 강남구']){
    const result=await repos.meetings.list({location:name})
    const ids=result.map(m=>m.id)
    assert.ok(ids.includes(old.id) && ids.includes('canonical-region-fixture'))
  }
})

test('public discovery excludes ended records but history and original storage remain unchanged', async () => {
  const db = createSeedDatabase(), source=db.meetings[0]
  const future=new Date(Date.now()+86400000).toISOString(), past=new Date(Date.now()-1000).toISOString()
  db.meetings=[['visible-open','OPEN',future],['visible-full','FULL',future],['hidden-closed','CLOSED',future],['hidden-expired','OPEN',past]].map(([id,status,meetAt])=>({...source,id,status,meetAt}))
  local.setItem(dbKey,JSON.stringify(db))
  assert.deepEqual((await repos.meetings.list({discoverableOnly:true})).map(m=>m.id).sort(),['visible-full','visible-open'])
  assert.deepEqual((await repos.meetings.list()).map(m=>m.id).sort(),['hidden-closed','hidden-expired','visible-full','visible-open'])
  assert.equal(JSON.parse(local.getItem(dbKey)).meetings.length,4)
})
