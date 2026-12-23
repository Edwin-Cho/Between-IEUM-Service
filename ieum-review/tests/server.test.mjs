// The server store on the team's own mock repositories, which follow the same contract as their Supabase ones.
// From the repository root: node --test ieum-review/tests/server.test.mjs
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let vite, createServerStore, basic, device, team, users, demo
function storage() {
  const stored = new Map()
  return {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, String(value)) },
    removeItem: key => { stored.delete(key) },
    key: i => [...stored.keys()][i] ?? null,
    clear: () => stored.clear(),
    get length() { return stored.size },
  }
}
for (const name of ['sessionStorage', 'localStorage']) Object.defineProperty(globalThis, name, { value: storage(), configurable: true })
const root = new URL('..', import.meta.url)

before(async () => {
  vite = await createServer({
    root: fileURLToPath(root), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  const load = path => vite.ssrLoadModule(fileURLToPath(new URL(path, root)))
  ;({ createServerStore, basic } = await load('server.ts'))
  ;({ device } = await load('bookmarks.ts'))
  team = (await load('../src/mocks/mockRepositories.ts')).createMockRepositories()
  const seed = await load('../src/mocks/seedData.ts')
  demo = seed.DEMO_USER_ID
  users = seed.createSeedDatabase().users
})
after(() => vite.close())
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); device.clear() })

async function until(check, text = String(check)) {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail('Timed out: ' + text)
}
async function as(id) {
  const { email, password } = users.find(u => u.id === id)
  await team.auth.signIn(email, password)
}
async function open(source = team, extras) {
  const store = createServerStore(source, extras)
  await until(() => store.snapshot().phase !== 'loading')
  return store
}
const settled = (store, user) => until(() => store.snapshot().user === user && store.snapshot().phase === 'ready', 'signed in as ' + user)
const meal = (store, id) => store.snapshot().meals.find(m => m.id === id)
const request = (store, id, user) => store.snapshot().requests.find(p => p.meetingId === id && p.userId === user)
const draft = change => ({ title: '저녁 같이 먹어요', menuCategory: '전골', area: '둔산동', location: '시청역 5번 출구', maxParticipants: 2,
  meetAt: new Date(Date.now() + 864e5).toISOString(), estimatedCost: 12000, description: '', ...change })

test('fills the screens from the team contract, for a guest and after login', async () => {
  const store = await open()
  assert.equal(store.snapshot().user, '')
  assert.deepEqual(store.snapshot().requests, [])
  assert.equal(meal(store, 'meeting-1').area, '서울 강남구')
  assert.equal(meal(store, 'meeting-1').location, '강남역 11번 출구 인근')
  assert.ok(store.snapshot().meals.every(m => store.snapshot().profiles.some(p => p.id === m.hostId)))
  await as(demo)
  await settled(store, demo)
  assert.equal(request(store, 'meeting-3', demo).status, 'CONFIRMED')
  assert.equal(meal(store, 'meeting-3').confirmedCount, 2)
})

test('a request, an approval and the last seat follow the same rules as the demo', async () => {
  const store = await open()
  await as(demo)
  await settled(store, demo)
  await store.meetings.requestJoin('meeting-1', demo)
  assert.equal(request(store, 'meeting-1', demo).status, 'PENDING')
  await as('user-jiwoo')
  await settled(store, 'user-jiwoo')
  const { id } = request(store, 'meeting-1', demo)
  await store.meetings.setParticipantStatus(id, 'CONFIRMED')
  assert.equal(meal(store, 'meeting-1').confirmedCount, 1)
  await assert.rejects(store.meetings.setParticipantStatus(id, 'CONFIRMED'), /이미 처리/)
})

test('a withdrawn request cannot be approved from the screen', async () => {
  const store = await open()
  await as(demo)
  await settled(store, demo)
  const { id } = request(store, 'meeting-7', 'user-minho')
  await team.meetings.cancelJoin('meeting-7', 'user-minho')
  await store.reload()
  await assert.rejects(store.meetings.setParticipantStatus(id, 'CONFIRMED'), /처리할 신청이 없어요/)
})

test('the neighbourhood and place survive a save in the single location column', async () => {
  await as(demo)
  const store = await open()
  const made = await store.meetings.create(demo, draft({ venue: 'han' }))
  assert.equal((await team.meetings.getById(made.id)).location, '둔산동 · 시청역 5번 출구')
  assert.equal('venue' in await team.meetings.getById(made.id), false)
  await store.meetings.update(made.id, draft({ location: '탄방역 1번 출구', area: '탄방동' }))
  assert.equal(meal(store, made.id).area, '탄방동')
  assert.equal(meal(store, made.id).location, '탄방역 1번 출구')
  await assert.rejects(store.meetings.create(demo, draft({ meetAt: new Date(0).toISOString() })))
})

test('works on the team schema as it is, and says what that schema cannot do', async () => {
  const store = await open()
  await store.bookmarks.set('', 'meeting-2', true)
  assert.deepEqual(store.snapshot().saved, ['meeting-2'])
  await as('user-jiwoo')
  await settled(store, 'user-jiwoo')
  assert.deepEqual(store.snapshot().saved, ['meeting-2'])
  assert.deepEqual(device.of(''), [])
  await assert.rejects(store.meetings.cancel('meeting-1', '일정이 생겼어요'), /아직/)
  assert.equal(meal(store, 'meeting-1').status, 'OPEN')
})

test('shows notices, endings, reasons and unread counts once a backend offers them', async () => {
  await as(demo)
  const calls = []
  const note = { id: 'n1', userId: demo, meetingId: 'meeting-6', kind: 'removed', actorId: 'user-jiwoo', createdAt: '', readAt: null }
  const store = await open(team, { ...basic(team),
    load: async user => ({ requests: [{ id: 'own', meetingId: 'meeting-6', userId: user, status: 'CANCELLED', joinedAt: '', ended: 'removed' }],
      cancelled: { 'meeting-8': '식당 사정이 생겼어요' }, notices: [note], saved: ['meeting-1'], unread: { 'meeting-3': 2 } }),
    host: { cancel: async (...args) => { calls.push(args) } } })
  assert.equal(request(store, 'meeting-6', demo).ended, 'removed')
  assert.equal(meal(store, 'meeting-8').cancelReason, '식당 사정이 생겼어요')
  await store.notices.markRead(demo, ['n1'])
  await store.chat.markRead('meeting-3', demo)
  assert.ok(store.snapshot().notices[0].readAt)
  assert.equal(store.snapshot().unread['meeting-3'], 0)
  const made = await store.meetings.create(demo, draft())
  await store.meetings.cancel(made.id, '')
  assert.deepEqual(calls, [[made.id, '']])
})

// Lets a test decide when the team's list call fails or answers.
function control() {
  const state = { down: false, hold: null }
  const list = async () => {
    if (state.down) throw Error('모임 목록을 불러오지 못했어요.')
    const rows = await team.meetings.list()
    await state.hold
    return rows
  }
  return { state, source: { ...team, meetings: { ...team.meetings, list } } }
}

test('the block list comes with every load, and changes at once', async () => {
  await as(demo)
  const other = users.find(u => u.id !== demo).id
  let list = [], asked = 0
  const safety = { blocked: async () => { asked++; return list }, block: async id => { list = [id] }, unblock: async () => { list = [] }, report: async () => {} }
  const store = await open(team, { ...basic(team), safety })
  await settled(store, demo)
  assert.deepEqual(store.snapshot().blocked, [])
  await store.safety.block(other)
  assert.deepEqual(store.snapshot().blocked, [other])
  assert.notEqual(store.snapshot().profiles.find(p => p.id === other).nickname, '이웃')
  await store.safety.unblock(other)
  assert.deepEqual(store.snapshot().blocked, [])
  await team.auth.signOut()
  await settled(store, '')
  const before = asked
  await store.reload()
  assert.equal(asked, before, 'a guest has no list to ask for')
})

test('a failed start can be retried, and a later failure keeps the content', async () => {
  const { state, source } = control()
  state.down = true
  const store = await open(source)
  assert.equal(store.snapshot().phase, 'failed')
  assert.match(store.snapshot().problem.text, /불러오지 못했어요/)
  state.down = false
  await store.reload()
  assert.equal(store.snapshot().phase, 'ready')
  assert.equal(store.snapshot().problem, null)
  state.down = true
  await store.reload()
  assert.equal(store.snapshot().phase, 'ready')
  assert.ok(store.snapshot().meals.length)
  assert.equal(store.snapshot().problem.retry, true)
})

test('an action that worked is not reported as failed when the refresh fails', async () => {
  await as(demo)
  const { state, source } = control()
  const store = await open(source)
  state.down = true
  await store.meetings.requestJoin('meeting-1', demo)
  assert.ok(store.snapshot().problem)
  state.down = false
  await store.reload()
  assert.equal(request(store, 'meeting-1', demo).status, 'PENDING')
})

test('one meal with a date that no browser can read does not take the others down', async () => {
  const list = async () => { const [first, ...rest] = await team.meetings.list(); return [{ ...first, meetAt: 'infinity' }, ...rest] }
  const store = await open({ ...team, meetings: { ...team.meetings, list } })
  assert.equal(store.snapshot().phase, 'ready')
  assert.equal(store.snapshot().meals.length, (await team.meetings.list()).length - 1)
})

test('a slow answer for one account never reaches the next one', async () => {
  await as(demo)
  const { state, source } = control()
  const store = await open(source)
  assert.ok(request(store, 'meeting-3', demo))
  let release
  state.hold = new Promise(resolve => { release = resolve })
  const slow = store.reload()
  await team.auth.signOut()
  await until(() => store.snapshot().user === '')
  assert.deepEqual(store.snapshot().requests, [])
  release()
  await slow
  assert.equal(store.snapshot().user, '')
  assert.deepEqual(store.snapshot().requests, [])
  assert.equal(store.snapshot().phase, 'ready')
})

test('a login that cannot be checked is not a logout, and losing one is explained', async () => {
  await as(demo)
  let offline = true, event
  const source = { ...team, auth: { ...team.auth, onAuthChange: callback => { event = callback; return () => {} },
    getCurrentUser: async () => { if (offline) throw Error('로그인 상태를 확인하지 못했어요.'); return team.auth.getCurrentUser() } } }
  const store = await open(source)
  event(null) // What the Supabase client says when a saved login could not be refreshed
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(store.snapshot().phase, 'failed')
  offline = false
  await store.reload()
  assert.equal(store.snapshot().user, demo)
  event(null)
  await settled(store, '')
  assert.match(store.snapshot().problem.text, /다시 로그인/)
  event({ id: demo, email: '' })
  await settled(store, demo)
  assert.equal(store.snapshot().problem, null)
})

test('asks for news once a minute while in use, and loads only when there is some', async t => {
  await as(demo)
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now: Date.now() })
  let version = 'a', asked = 0, loads = 0, fail = false
  const store = await open(team, { ...basic(team), load: user => { loads++; return basic(team).load(user) },
    version: async () => { asked++; if (fail) throw Error('offline'); return version } })
  const minutes = async n => { for (let i = 0; i < n; i++) { t.mock.timers.tick(60_000); await new Promise(resolve => setTimeout(resolve, 5)) } }
  await minutes(1)
  const start = loads
  await minutes(2)
  assert.deepEqual([asked, loads], [3, start])
  version = 'b'
  await minutes(1)
  assert.equal(loads, start + 1)
  fail = true
  await minutes(1)
  assert.equal(store.snapshot().problem, null)
  await minutes(20)
  assert.ok(asked <= 10, 'stops after ten minutes without use')
  await team.auth.signOut()
  await settled(store, '')
  const last = asked
  await minutes(1)
  assert.equal(asked, last)
})

test('a chat room merges live messages once, and reads again after a lost connection', async () => {
  await as(demo)
  let link, missed = []
  const source = { ...team, chat: { ...team.chat,
    listMessages: async id => [...await team.chat.listMessages(id), ...missed],
    subscribe: (id, row, status) => { link = status; return team.chat.subscribe(id, row, status) } } }
  const store = await open(source)
  const close = store.openRoom('meeting-3')
  const texts = () => store.snapshot().messages.map(row => row.content)
  await until(() => texts().length >= 3)
  const start = texts().length
  await store.chat.sendMessage('meeting-3', demo, ' 곧 도착해요 ')
  assert.deepEqual(texts().slice(start), ['곧 도착해요'])
  link('closed')
  assert.equal(store.snapshot().rooms['meeting-3'], 'closed')
  missed = [{ id: 'late', meetingId: 'meeting-3', senderId: 'user-hyun', content: '늦게 온 말', createdAt: new Date().toISOString() }]
  link('live')
  await until(() => texts().includes('늦게 온 말'))
  assert.equal(texts().length, start + 2)
  close()
  assert.deepEqual(store.snapshot().rooms, {})
})

test('a chat counts as live only when the database listens', async t => {
  const { createSupabaseExtras } = await vite.ssrLoadModule(fileURLToPath(new URL('supabase.ts', root)))
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let system, joined, removed = 0
  const channel = { on: (type, _, call) => { if (type === 'system') system = call; return channel }, subscribe: call => { joined = call; return channel } }
  const seen = [], stop = createSupabaseExtras({ channel: () => channel, removeChannel: () => { removed++ } }).subscribe('meeting-3', () => {}, status => seen.push(status))
  joined('SUBSCRIBED')
  system({ extension: 'presence', status: 'ok' })
  assert.deepEqual(seen, ['connecting'])
  system({ extension: 'postgres_changes', status: 'ok' })
  t.mock.timers.tick(20_000)
  assert.deepEqual(seen.splice(0), ['connecting', 'live'])
  system({ extension: 'postgres_changes', status: 'error' })
  joined('SUBSCRIBED') // Back after a lost connection, but the database never answers.
  t.mock.timers.tick(15_000)
  assert.deepEqual(seen.splice(0), ['closed', 'closed'])
  joined('SUBSCRIBED')
  stop()
  t.mock.timers.tick(20_000)
  assert.deepEqual([seen, removed], [[], 1])
})

test('only live.ts can reach a backend, and the demo page never loads it', async () => {
  const page = await readFile(new URL('index.html', root), 'utf8')
  assert.match(page, /connect-src 'none'/)
  assert.match(page, /src="\.\/main\.tsx"/)
  assert.doesNotMatch(page, /live/)
  const files = (await readdir(root)).filter(name => /\.tsx?$/.test(name) && name !== 'live.ts')
  for (const name of files) {
    const source = await readFile(new URL(name, root), 'utf8')
    assert.doesNotMatch(source, /import (?!type)[^\n]*(src\/services|@supabase)/, name)
    assert.doesNotMatch(source, /import\.meta\.env/, name)
    assert.doesNotMatch(source, /['"]\.\/live/, name)
  }
})
