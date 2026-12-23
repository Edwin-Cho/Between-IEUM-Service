// What a local database cannot show: people acting at the same moment, real login and sessions, and live chat.
// Runs only against a separate test project made with database/build-test-project.mjs. It stops at any other project.
//   node --test ieum-review/tests/integration/supabase.test.mjs            settings from <workspace>/.dbtest/test-project.env
//   IEUM_TEST_LOCAL=1 node --test …                                        rehearsal on the local stand-in. Proves nothing about Supabase.
// It sends no email. Each run signs in about ten times and applies about forty times as one person, so leave an hour between two runs.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { createServer } from 'vite'
import { people, testProject } from '../../database/build-test-project.mjs'
import { testSettings } from '../../database/test-project.mjs'

const local = process.env.IEUM_TEST_LOCAL === '1'
let { url, key, password } = local ? {} : testSettings()
const ready = local || !!(url && key && password)
const skip = !ready && 'No test project yet. Fill in test-project.env first.'
const onlyReal = skip || (local && 'Needs the real test project.')

let fetch, close = async () => {}, vite, load, everyone = []
const browser = () => createClient(url, key, { global: fetch && { fetch }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
async function login(n) {
  const client = browser()
  const { data, error } = await client.auth.signInWithPassword({ email: `person${n}@ieum-test.invalid`, password })
  assert.equal(error, null)
  return { client, id: data.user.id }
}
before(async () => {
  if (!ready) return
  if (local) {
    const [{ start }, { api }] = await Promise.all([import('../postgres.mjs'), import('../api.mjs')])
    const d = await start({ empty: true, open: false })
    ;[url, key, password] = ['https://local.invalid', 'public-key', 'rehearsal']
    await d.migrate(await testProject(password))
    fetch = api(d).fetch
    close = d.close
  }
  const mark = await browser().rpc('is_ieum_test_project')
  if (mark.data !== true) throw Error('This is not the IEUM test project, so nothing was tested. ' + (mark.error?.message ?? ''))
  vite = await createServer({ root: fileURLToPath(new URL('../../..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  load = path => vite.ssrLoadModule(fileURLToPath(new URL('../../../' + path, import.meta.url)))
  everyone = await Promise.all(Array.from({ length: people }, (_, i) => login(i + 1)))
  // Close what an earlier run left open. One person can have 20 open meals.
  for (const p of everyone) for (const m of ok(await p.client.from('meetings').select('id').eq('host_id', p.id).neq('status', 'CLOSED').gt('meet_at', new Date().toISOString())))
    ok(await p.client.rpc('cancel_meeting', { p_meeting_id: m.id, p_reason: '시험이 끝났어요' }))
}, { timeout: 60_000 })
after(async () => {
  await Promise.all(everyone.map(p => p.client.removeAllChannels()))
  await vite?.close()
  await close()
})

const ok = ({ data, error }) => { if (error) throw Object.assign(Error(error.message), error); return data }
async function meal(host, seats) {
  return ok(await host.client.from('meetings').insert({ host_id: host.id, title: '시험 모임', menu_category: '전골', location: '둔산동 · 시험 장소',
    meet_at: new Date(Date.now() + 864e5).toISOString(), max_participants: seats }).select().single()).id
}
const apply = (p, id) => p.client.from('meeting_participants').insert({ meeting_id: id, user_id: p.id }).then(ok)
const move = (actor, id, p, status) => actor.client.from('meeting_participants').update({ status }).eq('meeting_id', id).eq('user_id', p.id).select().then(ok)
const look = async (viewer, id) => ok(await viewer.client.from('meetings').select().eq('id', id).single())
const seats = async (host, id) => ok(await host.client.from('meeting_participants').select().eq('meeting_id', id))
/** Start everything together and keep every answer. */
const together = async actions => (await Promise.allSettled(actions.map(run => run()))).map(r => r.status === 'fulfilled' ? 'ok' : r.reason.code ?? r.reason.message)
const rounds = [1, 2, 3, 4, 5]

test('approvals at the same moment never fill more seats than there are', { skip }, async () => {
  const [host, ...guests] = everyone
  for (const round of rounds) {
    const id = await meal(host, 3)
    await Promise.all(guests.slice(0, 6).map(p => apply(p, id)))
    const answers = await together(guests.slice(0, 6).map(p => () => move(host, id, p, 'CONFIRMED')))
    assert.deepEqual(answers.sort(), ['P0001', 'P0001', 'P0001', 'P0001', 'ok', 'ok'], 'round ' + round)
    const row = await look(host, id)
    assert.deepEqual([row.confirmed_count, row.status, (await seats(host, id)).filter(p => p.status === 'CONFIRMED').length], [2, 'FULL', 2])
  }
})

test('lowering the seats and approving at the same moment cannot both win', { skip }, async () => {
  const [host, a, b] = everyone
  for (const round of rounds) {
    const id = await meal(host, 3)
    await Promise.all([apply(a, id), apply(b, id)])
    await move(host, id, a, 'CONFIRMED')
    const answers = await together([() => host.client.from('meetings').update({ max_participants: 2 }).eq('id', id).select().then(ok), () => move(host, id, b, 'CONFIRMED')])
    assert.deepEqual(answers.sort(), ['P0001', 'ok'], 'round ' + round)
    const row = await look(host, id)
    assert.ok(row.confirmed_count + 1 <= row.max_participants)
  }
})

test('withdrawing and approving at the same moment always leaves the diner out', { skip }, async () => {
  const [host, a] = everyone
  for (const round of rounds) {
    const id = await meal(host, 3)
    await apply(a, id)
    const [, withdrew] = await together([() => move(host, id, a, 'CONFIRMED'), () => move(a, id, a, 'CANCELLED')])
    const [{ status }] = await seats(host, id)
    assert.deepEqual([withdrew, status, (await look(host, id)).confirmed_count], ['ok', 'CANCELLED', 0], 'round ' + round)
  }
})

test('cancelling and approving at the same moment ends in one clear state', { skip }, async () => {
  const [host, a, b] = everyone
  for (const round of rounds) {
    const id = await meal(host, 4)
    await Promise.all([apply(a, id), apply(b, id)])
    const answers = await together([() => host.client.rpc('cancel_meeting', { p_meeting_id: id, p_reason: '시험' }).then(ok), () => move(host, id, a, 'CONFIRMED'), () => move(host, id, b, 'CONFIRMED')])
    assert.equal(answers[0], 'ok')
    assert.ok(answers.slice(1).every(x => x === 'ok' || x === 'P0001'), 'round ' + round + ': ' + answers)
    const row = await look(host, id)
    assert.deepEqual([row.status, row.confirmed_count], ['CLOSED', answers.slice(1).filter(x => x === 'ok').length])
    const news = ok(await a.client.from('notices').select('kind').eq('meeting_id', id).is('read_at', null))
    assert.deepEqual(news.map(n => n.kind), ['cancelled'])
  }
})

test('the same tap sent twice counts once', { skip }, async () => {
  const [host, a] = everyone, id = await meal(host, 4)
  assert.deepEqual((await together([() => apply(a, id), () => apply(a, id)])).sort(), ['23505', 'ok'])
  assert.deepEqual(await together([() => move(host, id, a, 'CONFIRMED'), () => move(host, id, a, 'CONFIRMED')]), ['ok', 'ok'])
  assert.equal((await look(host, id)).confirmed_count, 1)
  assert.equal(ok(await a.client.from('notices').select('id').eq('meeting_id', id)).length, 1)
})

test('two people blocking each other at the same moment do not lock up', { skip }, async () => {
  const [, , , , , , x, y] = everyone
  for (const round of rounds) {
    await Promise.all([x, y].map(p => p.client.from('blocks').delete().eq('blocker_id', p.id).then(ok)))
    const [one, two] = [await meal(x, 3), await meal(y, 3)]
    await Promise.all([apply(y, one), apply(x, two)])
    assert.deepEqual(await together([() => x.client.rpc('block_person', { p_user: y.id }).then(ok), () => y.client.rpc('block_person', { p_user: x.id }).then(ok)]), ['ok', 'ok'], 'round ' + round)
    assert.deepEqual([(await seats(x, one))[0].status, (await seats(y, two))[0].status], ['CANCELLED', 'CANCELLED'])
  }
  await Promise.all([x, y].map(p => p.client.from('blocks').delete().eq('blocker_id', p.id).then(ok)))
})

test('a block at the same moment as a request or an approval leaves nothing half open', { skip }, async () => {
  const [, , , , , , x, y] = everyone
  const unblock = () => y.client.from('blocks').delete().eq('blocker_id', y.id).then(ok)
  const block = () => y.client.rpc('block_person', { p_user: x.id }).then(ok)
  await unblock()
  for (const round of rounds) {
    const id = await meal(x, 3)
    const [applied, blocked] = await together([() => apply(y, id), block])
    assert.equal(blocked, 'ok')
    assert.deepEqual((await seats(x, id)).map(p => p.status), applied === 'ok' ? ['CANCELLED'] : [], 'request, round ' + round)
    await unblock()
    const other = await meal(x, 3)
    await apply(y, other)
    const [approved] = await together([() => move(x, other, y, 'CONFIRMED'), block])
    assert.deepEqual((await seats(x, other)).map(p => p.status), [approved === 'ok' ? 'CONFIRMED' : 'CANCELLED'], 'approval, round ' + round)
    await unblock()
  }
})

test('the privacy rules also hold through the real API', { skip }, async () => {
  const [host, a, , outsider] = everyone, id = await meal(host, 4), visitor = browser()
  await apply(a, id)
  await move(host, id, a, 'CONFIRMED')
  const code = async query => (await query).error?.code
  assert.equal(await code(visitor.from('profiles').select('nickname')), '42501')
  assert.equal(await code(visitor.from('meeting_participants').select('user_id')), '42501')
  assert.deepEqual(ok(await outsider.client.from('profiles').select('id')), [{ id: outsider.id }])
  assert.deepEqual(ok(await outsider.client.from('meeting_participants').select().eq('meeting_id', id)), [])
  assert.equal(await code(a.client.from('messages').insert({ meeting_id: id, sender_id: a.id, content: '과거', created_at: '2001-01-01' })), '42501')
  assert.equal(await code(host.client.from('meetings').delete().eq('id', id)), '42501')
  assert.equal(await code(a.client.from('reports').select('subject_id')), '42501')
  assert.ok(await code(visitor.schema('private').from('participation_log').select()), 'the private schema is not reachable')
  assert.equal((await look({ client: visitor }, id)).confirmed_count, 1)
})

test('questions through the real API: a visitor needs the number, and nobody reads the table', { skip }, async () => {
  const visitor = browser(), [me, other] = everyone, code = async query => (await query).error?.code
  const guest = ok(await visitor.rpc('send_inquiry', { p_topic: 'account', p_content: '코드가 안 와요' }))
  const mine = ok(await me.client.rpc('send_inquiry', { p_topic: 'other', p_content: '질문이에요' }))
  const read = async (client, ids = []) => ok(await client.rpc('get_inquiries', { p_ids: ids })).map(q => q.id)
  assert.deepEqual([await read(visitor), await read(visitor, [guest, mine]), await read(me.client), await read(other.client, [mine])], [[], [guest], [mine], []])
  for (const client of [visitor, me.client]) assert.equal(await code(client.from('inquiries').select('content')), '42501')
  assert.deepEqual(ok(await me.client.from('inquiries').select('id').eq('state', 'answered')), [])
})

test('usage events are checked when they come through the real API', { skip }, async () => {
  const visitor = browser(), session = crypto.randomUUID()
  const counts = async () => ok(await visitor.rpc('get_analytics_summary')).eventCounts
  const track = (event_name, properties = {}) => visitor.from('analytics_events').insert({ session_id: session, event_name, properties }).then(ok)
  const before = await counts()
  await track('page_view')
  await track('chat_message_sent', { meetingId: crypto.randomUUID() }) // Visitors cannot send messages.
  const now = await counts()
  assert.equal(now.page_view, (before.page_view ?? 0) + 1)
  assert.equal(now.chat_message_sent ?? 0, before.chat_message_sent ?? 0)
})

test('this app’s data layer runs on it', { skip }, async () => {
  const [{ createSupabaseRepositories }, { createServerStore }, { createSupabaseExtras }] = await Promise.all(
    ['src/services/supabase/supabaseRepositories.ts', 'ieum-review/server.ts', 'ieum-review/supabase.ts'].map(load))
  const [host, a] = everyone, id = await meal(host, 4)
  await apply(a, id)
  const store = createServerStore(createSupabaseRepositories(a.client), createSupabaseExtras(a.client))
  for (let i = 0; i < 200 && store.snapshot().phase === 'loading'; i++) await new Promise(resolve => setTimeout(resolve, 50))
  assert.deepEqual([store.snapshot().phase, store.snapshot().user], ['ready', a.id])
  assert.equal(store.snapshot().requests.find(p => p.meetingId === id).status, 'PENDING')
  assert.match(store.snapshot().profiles.find(p => p.id === host.id).nickname, /^시험/)
})

test('a message sent while the chat is still connecting is not lost', { skip: onlyReal, timeout: 30_000 }, async () => {
  // The first test here that uses live chat. Restart the chat service before the run, or this passes without proving anything.
  const [{ createSupabaseRepositories }, { createServerStore }, { createSupabaseExtras }] = await Promise.all(
    ['src/services/supabase/supabaseRepositories.ts', 'ieum-review/server.ts', 'ieum-review/supabase.ts'].map(load))
  const [host, a] = everyone, id = await meal(host, 4)
  await apply(a, id); await move(host, id, a, 'CONFIRMED')
  const store = createServerStore(createSupabaseRepositories(a.client), createSupabaseExtras(a.client)), sent = []
  const texts = () => store.snapshot().messages.map(m => m.content)
  for (let i = 0; i < 200 && store.snapshot().phase === 'loading'; i++) await new Promise(resolve => setTimeout(resolve, 50))
  const close = store.openRoom(id), started = Date.now()
  // One every 300 ms, from before the connection until well after it.
  for (let after = 0; after < 3;) {
    sent.push('말 ' + sent.length)
    ok(await host.client.from('messages').insert({ meeting_id: id, sender_id: host.id, content: sent.at(-1) }))
    await new Promise(resolve => setTimeout(resolve, 300))
    if (store.snapshot().rooms[id] === 'live') after++
    assert.ok(Date.now() - started < 20_000, 'never live: ' + store.snapshot().rooms[id])
  }
  for (let i = 0; i < 50 && texts().length < sent.length; i++) await new Promise(resolve => setTimeout(resolve, 100))
  close()
  assert.deepEqual(texts(), sent)
})

test('sessions: a refused token, a revoked session and a changed password', { skip: onlyReal }, async () => {
  const { createSupabaseExtras } = await load('ieum-review/supabase.ts')
  const broken = createClient(url, key, { auth: { persistSession: false }, global: { headers: { Authorization: 'Bearer ' + ['e30', 'e30', 'x'].join('.') } } })
  assert.match((await broken.from('meetings').select('id').limit(1)).error.code, /^PGRST30/)
  const [one, two] = await Promise.all([login(8), login(8)])
  assert.equal((await createSupabaseExtras(two.client).currentUser()).id, two.id)
  // A new password must end the other session. Then put the old one back.
  assert.equal((await one.client.auth.updateUser({ password: password + '-2' })).error, null)
  try { assert.equal(await createSupabaseExtras(two.client).currentUser(), null) } finally {
    assert.equal((await one.client.auth.updateUser({ password })).error, null)
  }
})

test('live chat reaches members only, and stops when someone is removed', { skip: onlyReal, timeout: 60_000 }, async () => {
  const [host, a, b, outsider] = everyone, id = await meal(host, 4), heard = new Map()
  await Promise.all([apply(a, id), apply(b, id)])
  await move(host, id, a, 'CONFIRMED'); await move(host, id, b, 'CONFIRMED')
  await Promise.all([a, b, outsider].map(p => new Promise((resolve, reject) => {
    heard.set(p, [])
    // The database starts to listen after SUBSCRIBED, and says so in a system message.
    p.client.channel('test:' + id).on('system', {}, e => { if (e.extension === 'postgres_changes') { if (e.status === 'ok') resolve(); else reject(Error(e.message)) } })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'meeting_id=eq.' + id },
      ({ new: row }) => heard.get(p).push(row.content)).subscribe()
  })))
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  const say = content => host.client.from('messages').insert({ meeting_id: id, sender_id: host.id, content }).then(ok)
  const wait = async text => { for (let i = 0; i < 100 && !heard.get(a).includes(text); i++) await pause(100); await pause(1500) }
  await say('모두에게')
  await wait('모두에게')
  await move(host, id, b, 'CANCELLED')
  await say('해제 뒤')
  await wait('해제 뒤')
  assert.deepEqual([a, b, outsider].map(p => heard.get(p)), [['모두에게', '해제 뒤'], ['모두에게'], []])
})
