// The team's Supabase adapter and this app's data layer on the local database, through a stand-in for the web API.
// Shows what works, and which parts of the team's adapter need a change first. Real login and live chat are tested in integration/.
// From the repository root: node --test ieum-review/tests/database-api.test.mjs
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { createServer } from 'vite'
import { api } from './api.mjs'
import { start } from './postgres.mjs'

const root = new URL('../../', import.meta.url), path = name => fileURLToPath(new URL(name, root))
function storage() {
  const stored = new Map()
  return { getItem: key => stored.get(key) ?? null, setItem: (key, value) => { stored.set(key, String(value)) }, removeItem: key => { stored.delete(key) },
    key: i => [...stored.keys()][i] ?? null, clear: () => stored.clear(), get length() { return stored.size } }
}
for (const name of ['sessionStorage', 'localStorage']) Object.defineProperty(globalThis, name, { value: storage(), configurable: true })

let d, vite, web, today, patched, createServerStore, createSupabaseExtras, device, folder, TERMS
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'ieum-patched-'))
  vite = await createServer({ root: fileURLToPath(root), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null, fs: { strict: false } }, optimizeDeps: { noDiscovery: true } })
  const adapter = 'src/services/supabase/supabaseRepositories.ts'
  await Promise.all([
    start().then(db => { d = db }),
    vite.ssrLoadModule(path(adapter)).then(m => { today = m.createSupabaseRepositories }),
    // The proposed change for the team, applied to a copy.
    cp(path('src/services'), join(folder, 'src/services'), { recursive: true })
      .then(() => promisify(execFile)('git', ['apply', '--ignore-whitespace', path('ieum-review/database/team/2-adapter.patch')], { cwd: folder }))
      .then(() => vite.ssrLoadModule(join(folder, adapter))).then(m => { patched = m.createSupabaseRepositories }),
    vite.ssrLoadModule(path('ieum-review/server.ts')).then(m => { createServerStore = m.createServerStore }),
    vite.ssrLoadModule(path('ieum-review/supabase.ts')).then(m => { createSupabaseExtras = m.createSupabaseExtras }),
    vite.ssrLoadModule(path('ieum-review/terms.ts')).then(m => { TERMS = m.TERMS }),
    vite.ssrLoadModule(path('ieum-review/bookmarks.ts')).then(m => { device = m.device }),
  ])
})
after(async () => { await Promise.all([vite.close(), d?.close(), rm(folder, { recursive: true, force: true })]) })
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); device.clear(); web = api(d) })

async function until(check, text = String(check)) {
  for (let i = 0; i < 400; i++) {
    if (check()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  assert.fail('Timed out: ' + text)
}
const setPassword = (id, password) => d.admin(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1`, [id, password])
const emailOf = async id => (await d.admin('select email from auth.users where id = $1', [id]))[0].email
/** A browser of its own, signed in when a person is given. */
async function browser(user) {
  const client = createClient('https://local.invalid', 'public-key', { global: { fetch: web.fetch }, auth: { storage: storage(), autoRefreshToken: false, detectSessionInUrl: false } })
  if (user) {
    await setPassword(user, 'synthetic')
    const { error } = await client.auth.signInWithPassword({ email: await emailOf(user), password: 'synthetic' })
    assert.equal(error, null)
  }
  return client
}
async function open(user, adapter = today) {
  const client = await browser(user), team = adapter(client)
  let deliver = () => {}
  // Live delivery is not part of the stand-in.
  const subscribe = (_, row, status) => { deliver = row; status?.('live'); return () => {} }
  const store = createServerStore(team, { ...createSupabaseExtras(client), subscribe })
  await until(() => store.snapshot().phase !== 'loading')
  assert.equal(store.snapshot().problem, null)
  return { store, client, team, view: store.snapshot, deliver: row => deliver(row), meal: id => store.snapshot().meals.find(m => m.id === id),
    request: (id, who) => store.snapshot().requests.find(p => p.meetingId === id && p.userId === who), name: id => store.snapshot().profiles.find(p => p.id === id)?.nickname }
}
const tomorrow = new Date(Date.now() + 864e5).toISOString()
const draft = change => ({ title: '저녁 같이 먹어요', menuCategory: '전골', location: '둔산동 · 시청역 5번 출구', maxParticipants: 4,
  meetAt: tomorrow, estimatedCost: 12000, description: '', ...change })

for (const [version, pick] of [['today', () => today], ['with the proposed patch', () => patched]]) {
  test(`the team's adapter ${version}: every action works on the proposed database`, async () => {
    const [host, guest] = [await d.person('민지'), await d.person('도윤')]
    const h = pick()(await browser(host)), g = pick()(await browser(guest))
    const m = await h.meetings.create(host, draft())
    assert.equal(m.status, 'OPEN')
    await g.meetings.requestJoin(m.id, guest)
    await assert.rejects(g.meetings.requestJoin(m.id, guest), /이미 신청한/)
    await g.meetings.cancelJoin(m.id, guest)
    const again = await g.meetings.requestJoin(m.id, guest)
    await assert.rejects(g.meetings.setParticipantStatus(again.id, 'CONFIRMED'))
    assert.equal((await h.meetings.setParticipantStatus(again.id, 'CONFIRMED')).status, 'CONFIRMED')
    assert.deepEqual((await h.meetings.listParticipants(m.id)).map(p => p.userId), [guest])
    assert.equal((await g.meetings.listMine(guest)).joined[0].confirmedCount, 1)
    assert.equal((await h.meetings.update(m.id, draft({ maxParticipants: 2 }))).status, 'FULL')
    await g.chat.sendMessage(m.id, guest, '곧 도착해요')
    assert.equal((await h.chat.listMessages(m.id))[0].content, '곧 도착해요')
    assert.equal((await g.auth.updateProfile(guest, { bio: '국물파' })).bio, '국물파')
    await g.analytics.track('chat_message_sent', { meetingId: m.id, messageLength: 6 }, guest)
    assert.equal((await d.admin(`select 1 from analytics_events where user_id = $1`, [guest])).length, 1)
    assert.ok((await h.analytics.getSummary()).eventCounts)
  })
}

test('the team’s adapter needs its patch before proposal 02: seat counts and names of others', async () => {
  const [host, outsider] = [await d.person('민지'), await d.person()], id = await d.meeting(host)
  await d.guest(id, host)
  const read = async (create, user) => {
    const team = create(await browser(user))
    return [(await team.meetings.getById(id)).confirmedCount, await team.auth.getProfile(host).then(p => p?.nickname ?? null, e => e.message)]
  }
  assert.deepEqual(await read(today, outsider), [0, null], 'today: a member sees no guests and no host name')
  assert.deepEqual(await read(today, null), [1, '이 작업을 할 권한이 없어요.'], 'today: a visitor gets an error for the host name')
  for (const user of [outsider, null]) assert.deepEqual(await read(patched, user), [1, '민지'])
  assert.equal((await patched(await browser(host)).auth.getProfile(host)).trustScore > 0, true, 'the own profile stays whole')
})

test('the patched adapter also runs on the database as it is today', async () => {
  const old = await start({ proposals: [] })
  try {
    const host = await old.person('민지'), id = await old.meeting(host)
    await old.guest(id, host)
    const calls = api(old)
    const team = patched(createClient('https://local.invalid', 'public-key', { global: { fetch: calls.fetch }, auth: { persistSession: false } }))
    assert.equal((await team.meetings.list())[0].confirmedCount, 1)
    assert.equal((await team.auth.getProfile(host)).nickname, '민지')
  } finally { await old.close() }
})

test('this app: a visitor sees seats and hosts, never the guests', async () => {
  const host = await d.person('민지'), id = await d.meeting(host), guest = await d.guest(id, host)
  const { view, meal, name } = await open()
  assert.deepEqual([meal(id).confirmedCount, meal(id).area, meal(id).location, name(host)], [1, '둔산동', '시청역 5번 출구', '민지'])
  assert.deepEqual([view().requests, name(guest)], [[], undefined])
  assert.ok(view().profiles.every(p => p.bio === '' && p.trustScore === 0))
})

test('this app: from request to approval, change and cancellation, with news for the right person', async () => {
  const [host, guest, outsider] = [await d.person('민지'), await d.person('도윤'), await d.person()]
  const h = await open(host), g = await open(guest)
  const { id } = await h.store.meetings.create(host, draft({ location: '시청역 5번 출구', area: '둔산동' }))
  await g.store.reload()
  await g.store.meetings.requestJoin(id, guest)
  await h.store.reload()
  assert.equal(h.name(guest), '도윤', 'the host learns who applied')
  await h.store.meetings.setParticipantStatus(h.request(id, guest).id, 'CONFIRMED')
  assert.equal(h.meal(id).confirmedCount, 1)
  await g.store.reload()
  const kinds = view => view().notices.filter(n => !n.readAt).map(n => n.kind)
  assert.deepEqual([kinds(g.view), kinds(h.view)], [['approved'], []])
  await g.store.notices.markRead(guest, [g.view().notices[0].id])
  await g.store.reload()
  assert.deepEqual(kinds(g.view), [])
  await h.store.meetings.update(id, draft({ location: '시청역 5번 출구', area: '탄방동', estimatedCost: 15000 }))
  await g.store.reload()
  assert.deepEqual(g.view().notices[0].before, { location: '둔산동 · 시청역 5번 출구', estimatedCost: 12000 })
  await h.store.meetings.update(id, draft({ location: '탄방역 1번 출구', area: '탄방동', estimatedCost: 15000 }))
  await g.store.reload()
  assert.equal(g.view().notices[0].before.location, '시청역 5번 출구')
  await h.store.meetings.cancel(id, '갑자기 일이 생겼어요')
  await g.store.reload()
  const o = await open(outsider)
  assert.deepEqual([kinds(g.view), g.meal(id).cancelReason, g.meal(id).status], [['cancelled'], '갑자기 일이 생겼어요', 'CLOSED'])
  assert.equal(o.meal(id).cancelReason, '', 'others learn that it was cancelled, not why')
  // A decision that is too late shows the database's own words.
  await assert.rejects(g.store.meetings.requestJoin(id, guest), /종료|이미/)
})

test('this app: endings, bookmarks and unread chat', async () => {
  const host = await d.person('민지'), id = await d.meeting(host), other = await d.meeting(host), guest = await d.guest(id, host), waiting = await d.guest(other, host, 'PENDING')
  device.set('', id, true); device.set('', 'meeting-2', true)
  const w = await open(waiting)
  assert.deepEqual([w.view().saved, device.of('')], [[id], []], 'a guest’s bookmarks join the account, and one from the demo does not block them')
  await w.store.bookmarks.set(waiting, id, true); await w.store.bookmarks.set(waiting, other, true); await w.store.bookmarks.set(waiting, id, false)
  await w.store.reload()
  assert.deepEqual(w.view().saved, [other])
  await d.move(host, other, waiting, 'CANCELLED')
  await w.store.reload()
  assert.equal(w.request(other, waiting).ended, 'declined')

  await d.say(host, id, '하나'); await d.say(host, id, '둘')
  const g = await open(guest)
  assert.equal(g.view().unread[id], 2)
  const close = g.store.openRoom(id)
  await until(() => g.view().messages.length === 2)
  await d.say(host, id, '셋') // Sent, but not delivered yet
  await g.store.chat.markRead(id, guest)
  await g.store.reload()
  assert.equal(g.view().unread[id], 1)
  close()
  // Someone who left keeps a name in the conversation.
  const gone = await d.guest(id, host)
  await d.say(gone, id, '먼저 갈게요')
  await d.move(gone, id, gone, 'CANCELLED')
  g.store.openRoom(id)
  await until(() => g.view().profiles.some(p => p.id === gone && p.nickname !== '이웃'))
})

test('this app: block and report', async () => {
  const [host, guest] = [await d.person('민지'), await d.person()], id = await d.meeting(host)
  await d.apply(guest, id)
  const g = await open(guest)
  await g.store.safety.report({ meetingId: id, reason: 'spam', details: '광고예요' })
  await g.store.safety.block(host)
  assert.equal(g.request(id, guest).status, 'CANCELLED')
  assert.deepEqual(g.view().blocked, [host])
  await assert.rejects(g.store.meetings.requestJoin(id, guest), /지금은 신청할 수 없는/)
  await g.store.safety.unblock(host)
  assert.deepEqual(g.view().blocked, [])
  await g.store.meetings.requestJoin(id, guest)
})

test('this app: one load is a handful of requests, however many people and meals there are', async () => {
  const host = await d.person(), ids = await Promise.all([1, 2, 3, 4].map(() => d.meeting(host)))
  for (const id of ids) await d.guest(id, host)
  const { store } = await open(host)
  assert.equal(store.snapshot().mustAgree, true)
  await store.account.agree()
  assert.equal(store.snapshot().mustAgree, false)
  assert.deepEqual(await d.admin('select version::text from agreements where user_id = $1', [host]), [{ version: TERMS }])
  web.calls.length = 0
  await store.reload()
  // Whether someone agreed is not asked again.
  // The team's list still counts seats itself. That one request disappears with the patch.
  assert.deepEqual(web.calls.sort(), ['GET blocks', 'GET inquiries', 'GET meeting_participants', 'GET meeting_participants', 'GET meetings', 'GET meetings', 'POST rpc/get_my_activity'])
})

test('this app: a question gets its answer in the app, with and without a login', async () => {
  localStorage.removeItem('ieum.review.asked.v1')
  const user = await d.person(), mine = await open(user), guest = await open()
  const answer = (text, reply) => d.admin('update inquiries set answer = $2 where content = $1', [text, reply])
  await mine.store.help.send('bug', '지도가 안 보여요')
  assert.equal(localStorage.getItem('ieum.review.asked.v1'), null, 'an account needs no note on this device')
  await answer('지도가 안 보여요', '고쳤어요')
  await mine.store.reload()
  assert.equal(mine.view().answers, 1)
  assert.deepEqual((await mine.store.help.list()).map(q => [q.topic, q.content, q.answer]), [['bug', '지도가 안 보여요', '고쳤어요']])
  assert.equal(mine.view().answers, 0)
  await mine.store.reload()
  assert.equal(mine.view().answers, 0)

  await guest.store.help.send('account', '로그인이 안 돼요')
  assert.deepEqual((await guest.store.help.list()).map(q => [q.content, q.answer]), [['로그인이 안 돼요', undefined]])
  await answer('로그인이 안 돼요', '비밀번호를 새로 만들어 주세요')
  assert.equal((await guest.store.help.list())[0].answer, '비밀번호를 새로 만들어 주세요')
  web.down = true
  await assert.rejects(guest.store.help.list(), /인터넷 연결/)
  web.down = false
  assert.equal(JSON.parse(localStorage.getItem('ieum.review.asked.v1')).length, 1, 'a failure forgets nothing')
  await d.admin('delete from inquiries')
  assert.deepEqual([await guest.store.help.list(), localStorage.getItem('ieum.review.asked.v1')], [[], '[]'])
})

test('this app: the agreement belongs to the address that ticked the boxes, and to nobody else', async () => {
  const { store, view } = await open(), other = await d.person(), email = 'ticked@synthetic.invalid'
  const enter = async (address, id) => {
    web.code = '123456'
    await store.account.confirm(address, '123456')
    await until(() => view().user === id && view().phase === 'ready')
    const answer = view().mustAgree
    await store.account.signOut()
    await until(() => view().user === '' && view().phase === 'ready')
    return answer
  }
  assert.equal(await store.account.signUp(email, 'long enough', '새이웃'), false)
  const [{ id }] = await d.admin('select id from auth.users where email = $1', [email])
  assert.equal(await enter(await emailOf(other), other), true, 'someone else on the same device is asked')
  assert.equal(await enter(email, id), false)
  assert.deepEqual((await d.admin('select user_id from agreements where user_id = any($1)', [[id, other]])).map(r => r.user_id), [id])
  web.code = '123456'
})

test('login help: same answer for every address, one code, one new password', async () => {
  const user = await d.person(), email = await emailOf(user), { store } = await open()
  await setPassword(user, 'synthetic')
  const { account } = store
  await account.requestReset(' ' + email.toUpperCase()); await account.requestReset('nobody@synthetic.invalid'); await account.resend('new@synthetic.invalid')
  assert.deepEqual(web.mails, [['recover', email], ['recover', 'nobody@synthetic.invalid'], ['resend', 'new@synthetic.invalid']])
  await assert.rejects(account.requestReset(email), /1분에 한 번/)
  await assert.rejects(account.resetPassword(email, '000000', 'new-password'), /코드가 맞지 않거나/)
  await assert.rejects(account.resetPassword(email, '123456', 'short'), /더 길고/)
  await account.resetPassword(email, '123456', 'new-password') // The used code is not sent again.
  await until(() => store.snapshot().user === user && store.snapshot().phase === 'ready')
  await account.signOut()
  await until(() => store.snapshot().user === '' && store.snapshot().phase === 'ready')
  assert.equal(store.snapshot().problem, null)
  await assert.rejects(account.signIn(email, 'synthetic'), /올바르지/)
  await account.signIn(email, 'new-password')
  web.down = true
  await assert.rejects(account.requestReset('third@synthetic.invalid'), /인터넷 연결/)
})

test('this app: leaving asks for the password, signs out here, and the others see what happened', async () => {
  const me = await d.person('떠날이'), friend = await d.person('남을이'), id = await d.meeting(me), other = await d.meeting(friend)
  await d.guest(id, me, 'PENDING'); await d.apply(friend, id); await d.apply(me, other); await d.move(friend, other, me, 'CONFIRMED')
  const [mine, theirs] = [await open(me), await open(friend)], email = await emailOf(me)
  sessionStorage.setItem('ieum.review.draft.note', '"unsent"')
  await assert.rejects(mine.store.account.remove('guess'), { message: '비밀번호가 맞지 않아요.' })
  web.down = true
  await assert.rejects(mine.store.account.remove('synthetic'), /인터넷 연결/)
  web.down = false
  assert.equal(mine.view().user, me)
  await mine.store.account.remove('synthetic')
  await until(() => mine.view().user === '' && mine.view().phase === 'ready')
  assert.deepEqual([mine.view().problem, mine.view().requests, sessionStorage.length, (await mine.client.auth.getSession()).data.session], [null, [], 0, null])
  await theirs.store.reload()
  assert.deepEqual([theirs.meal(id).status, theirs.meal(id).cancelReason, theirs.name(theirs.meal(id).hostId), theirs.meal(other).confirmedCount], ['CLOSED', '호스트가 이음을 떠났어요.', '탈퇴한 이웃', 0])
  assert.deepEqual(theirs.view().notices.map(n => [n.kind, theirs.name(n.actorId)]).sort(), [['cancelled', '탈퇴한 이웃'], ['left', '탈퇴한 이웃']])
  // The address is free again.
  assert.equal((await (await browser()).auth.signUp({ email, password: 'long enough' })).error, null)
})

test('a network failure is not a logout, and a refused login is', async () => {
  const client = await browser(await d.person()), { currentUser } = createSupabaseExtras(client)
  web.down = true
  await assert.rejects(currentUser(), /인터넷 연결/)
  assert.equal(await today(client).auth.getCurrentUser(), null, 'the team’s adapter cannot tell the two apart today')
  await assert.rejects(patched(client).auth.getCurrentUser(), /인터넷 연결/)
  web.down = false
  assert.ok(await currentUser())
  const refused = createClient('https://local.invalid', 'k', { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer x.' + Buffer.from('{}').toString('base64url') + '.x' }, fetch: web.fetch } })
  assert.equal(await createSupabaseExtras(refused).currentUser(), null)
})
