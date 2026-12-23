// Rules and access of the database proposals, tried as a visitor and as signed-in people, never as the owner.
// From the repository root: node --test ieum-review/tests/database-rules.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { denied, start } from './postgres.mjs'

let d, as, admin
before(async () => { d = await start(); ({ as, admin } = d) })
after(() => d.close())
const refused = (promise, message) => assert.rejects(promise, message)
const backdate = id => admin(`update meetings set meet_at = now() - interval '1 minute' where id = $1`, [id])
const notices = (user, id) => as(user, 'select kind, before, read_at, actor_id from notices where meeting_id = $1 order by created_at', [id])
const unread = async (user, id) => (await notices(user, id)).filter(n => !n.read_at).map(n => n.kind)

test('finding 2: approvals stop at the last seat, and no path can store an overfilled meeting', async () => {
  const host = await d.person(), id = await d.meeting(host, { seats: 3 })
  await d.guest(id, host); await d.guest(id, host)
  const late = await d.person()
  await refused(d.apply(late, id), /마감/)
  assert.equal((await d.row(id)).status, 'FULL')
  // Someone who applied while there was room.
  const other = await d.meeting(host, { seats: 2 })
  const [a, b] = [await d.guest(other, host, 'PENDING'), await d.guest(other, host, 'PENDING')]
  await d.move(host, other, a, 'CONFIRMED')
  await refused(d.move(host, other, b, 'CONFIRMED'), /정원이 가득 찼어요/)
  assert.equal((await d.request(other, b)).status, 'PENDING')
  // Even an administrator with the rules switched off meets the constraint.
  await admin('alter table meetings disable trigger user')
  await refused(admin('update meetings set confirmed_count = 2 where id = $1', [other]), { code: '23514' })
  await admin('alter table meetings enable trigger user')
  // Leaving opens the seat again.
  await d.move(a, other, a, 'CANCELLED')
  assert.deepEqual([(await d.row(other)).status, (await d.row(other)).confirmed_count], ['OPEN', 0])
  await d.move(host, other, b, 'CONFIRMED')
})

test('finding 3: every change of a request, by everyone, is either allowed by the table or refused', async () => {
  const states = ['PENDING', 'CONFIRMED', 'CANCELLED']
  const allowed = { 'self CANCELLED PENDING': null, 'self PENDING CANCELLED': 'withdrawn', 'self CONFIRMED CANCELLED': 'withdrawn',
    'host PENDING CONFIRMED': null, 'host PENDING CANCELLED': 'declined', 'host CONFIRMED CANCELLED': 'removed' }
  const stranger = await d.person()
  for (const from of states) for (const to of states) for (const actor of ['self', 'host', 'fellow', 'stranger', 'visitor']) {
    const host = await d.person(), id = await d.meeting(host, { seats: 5 }), fellow = await d.guest(id, host)
    const self = await d.guest(id, host, from === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING')
    if (from === 'CANCELLED') await d.move(self, id, self, 'CANCELLED')
    const before = await d.request(id, self)
    const name = [actor, from, to].join(' ')
    let error
    const rows = await d.move({ self, host, fellow, stranger, visitor: null }[actor], id, self, to).catch(e => { error = e; return [] })
    const now = await d.request(id, self)
    if (name in allowed) {
      assert.equal(error, undefined, name)
      assert.deepEqual([now.status, now.ended], [to, allowed[name]], name)
    } else {
      assert.deepEqual(now, before, name)
      // Repeating the same status is harmless for the two people involved. Everyone else reaches no row, or gets an error.
      // A diner cannot even name CONFIRMED.
      const repeat = from === to && (actor === 'host' || (actor === 'self' && to !== 'CONFIRMED'))
      assert.ok(repeat ? rows.length === 1 : error || rows.length === 0, name)
    }
    assert.equal((await d.row(id)).confirmed_count, now.status === 'CONFIRMED' ? 2 : 1, name)
  }
})

test('people can only apply for themselves, once, and never choose the outcome', async () => {
  const host = await d.person(), id = await d.meeting(host), [a, b] = [await d.person(), await d.person()]
  await refused(as(a, 'insert into meeting_participants (meeting_id, user_id) values ($1, $2)', [id, b]), /본인만/)
  await refused(as(a, `insert into meeting_participants (meeting_id, user_id, status) values ($1, $2, 'CONFIRMED')`, [id, a]), denied)
  await refused(as(null, 'insert into meeting_participants (meeting_id, user_id) values ($1, $2)', [id, a]), denied)
  await refused(d.apply(host, id), /내가 만든/)
  await d.apply(a, id)
  await refused(d.apply(a, id), { code: '23505' })
  await refused(as(a, `update meeting_participants set ended = 'removed' where user_id = $1`, [a]), denied)
  await refused(as(a, 'update meeting_participants set user_id = $2 where user_id = $1', [a, b]), denied)
  await refused(as(a, 'delete from meeting_participants where user_id = $1', [a]), denied)
  // A time sent by the app is ignored.
  await as(a, `update meeting_participants set status = 'CANCELLED' where user_id = $1`, [a])
  await as(a, `update meeting_participants set status = 'PENDING', joined_at = '2001-01-01' where user_id = $1`, [a])
  assert.ok(Date.now() - (await d.request(id, a)).joined_at < 6e4)
})

test('finding 4: nothing about a request changes after the start or after cancellation', async () => {
  const host = await d.person()
  for (const end of [backdate, id => as(host, 'select cancel_meeting($1, $2)', [id, '비가 많이 와요'])]) {
    const id = await d.meeting(host), waiting = await d.guest(id, host, 'PENDING'), inside = await d.guest(id, host), left = await d.guest(id, host, 'PENDING')
    await d.move(left, id, left, 'CANCELLED')
    await end(id)
    for (const [actor, user, status] of [[host, waiting, 'CONFIRMED'], [host, waiting, 'CANCELLED'], [host, inside, 'CANCELLED'],
      [inside, inside, 'CANCELLED'], [waiting, waiting, 'CANCELLED'], [left, left, 'PENDING']])
      await refused(d.move(actor, id, user, status), /이미 종료된/)
    await refused(d.apply(await d.person(), id), /이미 종료된/)
  }
})

test('finding 5: a meeting cannot be reopened, moved to the past, shrunk below its guests or given away', async () => {
  const host = await d.person(), id = await d.meeting(host, { seats: 4 })
  await d.guest(id, host); await d.guest(id, host)
  const edit = (set, target = id, user = host) => as(user, `update meetings set ${set} where id = $1 returning id`, [target])
  await refused(edit('max_participants = 2'), /정원을 줄일 수 없어요/)
  assert.equal((await edit('max_participants = 3')).length, 1)
  assert.equal((await d.row(id)).status, 'FULL')
  await refused(edit(`meet_at = now() - interval '1 hour'`), /앞으로의 일시/)
  await refused(edit(`title = ' '`), /제목/)
  for (const set of [`status = 'OPEN'`, `status = 'CLOSED'`, 'confirmed_count = 0', `created_at = now()`, 'cancelled_at = now()'])
    await refused(edit(set), denied)
  await refused(as(host, 'update meetings set host_id = $2 where id = $1', [id, await d.person()]), denied)
  assert.equal((await edit(`title = '남의 모임'`, id, await d.person())).length, 0)
  await refused(d.meeting(host, { at: d.soon(-1) }), /앞으로의 일시/)
  await as(host, 'select cancel_meeting($1, $2)', [id, '식당이 쉬어요'])
  await refused(edit(`title = '다시 열기'`), /이미 종료된/)
  const past = await d.meeting(host)
  await backdate(past)
  await refused(edit(`meet_at = now() + interval '1 day'`, past), /이미 종료된/)
})

test('finding 6: hosts cancel with a reason instead of deleting, and only the people involved can read it', async () => {
  const host = await d.person(), id = await d.meeting(host), stranger = await d.person()
  const inside = await d.guest(id, host), waiting = await d.guest(id, host, 'PENDING'), declined = await d.guest(id, host, 'PENDING')
  await d.move(host, id, declined, 'CANCELLED')
  const cancel = (user, reason) => as(user, 'select cancel_meeting($1, $2)', [id, reason])
  await refused(as(host, 'delete from meetings where id = $1', [id]), denied)
  await refused(cancel(stranger, '장난'), /호스트만/)
  await refused(cancel(null, '장난'), denied)
  await refused(cancel(host, '  '), /이유/)
  await refused(cancel(host, '가'.repeat(61)), /60자/)
  await cancel(host, ' 갑자기 일이 생겼어요 ')
  await refused(cancel(host, '또'), /이미 종료된/)
  const reason = async user => (await as(user, 'select reason from meeting_cancellations where meeting_id = $1', [id])).map(r => r.reason)
  for (const user of [host, inside, waiting]) assert.deepEqual(await reason(user), ['갑자기 일이 생겼어요'])
  for (const user of [stranger, declined]) assert.deepEqual(await reason(user), [])
  await refused(reason(null), denied)
  const [open] = await as(null, 'select * from meetings where id = $1', [id])
  assert.ok(open.cancelled_at && !JSON.stringify(open).includes('갑자기'))
  // Without guests no reason is needed.
  await as(host, 'select cancel_meeting($1)', [await d.meeting(host)])
})

test('the history of a request survives applying again, and nobody can read it through the API', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host, 'PENDING')
  await d.move(host, id, user, 'CANCELLED'); await d.move(user, id, user, 'PENDING'); await d.move(host, id, user, 'CONFIRMED')
  const log = await admin('select from_status, to_status, ended, actor_id = $2 as by_host from private.participation_log where meeting_id = $1 order by id', [id, host])
  assert.deepEqual(log.map(r => [r.from_status, r.to_status, r.ended, r.by_host]), [[null, 'PENDING', null, false],
    ['PENDING', 'CANCELLED', 'declined', true], ['CANCELLED', 'PENDING', null, false], ['PENDING', 'CONFIRMED', null, true]])
  for (const reader of [null, user, host]) await refused(as(reader, 'select * from private.participation_log'), denied)
})

test('finding 7: a profile belongs to its owner, and others get a nickname only when they have a reason', async () => {
  const [host, stranger] = [await d.person('호스트'), await d.person('모르는이')]
  const id = await d.meeting(host), inside = await d.guest(id, host), fellow = await d.guest(id, host), waiting = await d.guest(id, host, 'PENDING')
  assert.equal((await as(inside, 'select * from profiles')).length, 1)
  assert.equal((await as(inside, 'select * from profiles where id = $1', [host])).length, 0)
  await refused(as(null, 'select nickname from profiles'), denied)
  await refused(as(inside, 'update profiles set trust_score = 100 where id = $1', [inside]), denied)
  assert.equal((await as(inside, `update profiles set bio = '바꿈' where id = $1 returning id`, [host])).length, 0)
  const everyone = [host, inside, fellow, waiting, stranger]
  const known = async user => {
    const rows = await as(user, 'select * from get_public_profiles($1)', [everyone])
    assert.ok(rows.every(r => Object.keys(r).join() === 'id,nickname'))
    return everyone.map(p => +rows.some(r => r.id === p)).join('')
  }
  assert.equal(await known(null), '10000')
  assert.equal(await known(stranger), '10001')
  assert.equal(await known(waiting), '10010')
  assert.equal(await known(inside), '11100')
  assert.equal(await known(host), '11110')
  // Someone who wrote and then left keeps a name in the chat they left behind.
  await d.say(fellow, id)
  await d.move(fellow, id, fellow, 'CANCELLED')
  assert.equal(await known(inside), '11100')
  assert.equal(await known(fellow), '10100')
  await refused(as(host, 'select * from get_public_profiles($1)', [Array.from({ length: 201 }, () => crypto.randomUUID())]), /200명/)
})

test('finding 7: a missing nickname never falls back to the email address', async () => {
  const id = await d.person('', 'private.name@synthetic.invalid')
  assert.equal((await admin('select nickname from profiles where id = $1', [id]))[0].nickname, '이음러')
})

test('finding 8: seat counts are public, the people in the seats are not', async () => {
  const host = await d.person(), id = await d.meeting(host), stranger = await d.person()
  const inside = await d.guest(id, host), fellow = await d.guest(id, host), waiting = await d.guest(id, host, 'PENDING')
  const seen = async user => (await as(user, 'select user_id from meeting_participants where meeting_id = $1', [id])).map(r => r.user_id).sort()
  assert.deepEqual(await seen(stranger), [])
  assert.deepEqual(await seen(waiting), [waiting])
  assert.deepEqual(await seen(inside), [inside, fellow].sort())
  assert.deepEqual(await seen(host), [inside, fellow, waiting].sort())
  await refused(seen(null), denied)
  await refused(as(null, 'select * from meeting_participants'), denied)
  assert.deepEqual(await as(null, 'select meeting_id, status from meeting_participants where meeting_id = $1', [id]),
    [{ meeting_id: id, status: 'CONFIRMED' }, { meeting_id: id, status: 'CONFIRMED' }])
  for (const user of [null, stranger]) assert.equal((await as(user, 'select confirmed_count from meetings where id = $1', [id]))[0].confirmed_count, 2)
})

test('finding 9: the database sets the time and sender rules of a message', async () => {
  const host = await d.person(), id = await d.meeting(host), inside = await d.guest(id, host), waiting = await d.guest(id, host, 'PENDING')
  const send = (user, columns, values) => as(user, `insert into messages (meeting_id, sender_id, content${columns}) values ($1, $2, $3${values})`, [id, user, '안녕'])
  await send(inside, '', '')
  await refused(send(inside, ', created_at', `, '2001-01-01'`), denied)
  await refused(send(inside, ', id', `, gen_random_uuid()`), denied)
  await refused(send(waiting, '', ''), denied)
  await refused(send(null, '', ''), denied)
  await refused(as(inside, 'insert into messages (meeting_id, sender_id, content) values ($1, $2, $3)', [id, host, '사칭']), denied)
  await refused(d.say(inside, id, '   '), { code: '23514' })
  await refused(as(inside, `update messages set content = '고침'`), denied)
  await refused(as(inside, 'delete from messages'), denied)
  const [{ created_at }] = await as(host, 'select created_at from messages where meeting_id = $1', [id])
  assert.ok(Math.abs(Date.now() - created_at) < 6e4)
  await refused(as(host, `insert into meetings (host_id, title, menu_category, location, meet_at, max_participants, created_at)
    values ($1, '모임', '전골', '둔산동', now() + interval '1 day', 2, '2001-01-01')`, [host]), denied)
  // Leaving ends access at once. A cancelled meal keeps its chat for reading only.
  await d.move(host, id, inside, 'CANCELLED')
  assert.equal((await as(inside, 'select * from messages where meeting_id = $1', [id])).length, 0)
  await refused(d.say(inside, id), denied)
  await as(host, 'select cancel_meeting($1, $2)', [id, '취소해요'])
  assert.equal((await as(host, 'select * from messages where meeting_id = $1', [id])).length, 1)
  await refused(d.say(host, id), denied)
})

test('finding 10: usage events are checked, trimmed and limited, and never raise an error', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.person()
  const track = (who, session, name, properties = {}, claimed = null) => as(who,
    'insert into analytics_events (user_id, session_id, event_name, properties) values ($4, $1, $2, $3)', [session, name, properties, claimed])
  const stored = session => admin('select event_name, properties, user_id from analytics_events where session_id = $1', [session])
  await track(null, 's1', 'page_view', { path: '/meetings/' + id + '?q=비밀', referrer: 'https://example.invalid/me', email: 'a@b.invalid', note: { deep: 1 } })
  assert.deepEqual((await stored('s1'))[0].properties, { path: '/meetings/:id' })
  await track(null, 's2', 'filter_applied', { menuCategory: '전골', location: '우리 집 앞', hasQuery: true, date: null, status: 'x'.repeat(101) })
  assert.deepEqual((await stored('s2'))[0].properties, { menuCategory: '전골', hasQuery: true, date: null })
  await track(null, 's5', 'page_view', {}, host); await track(user, 's5', 'page_view', {}, host)
  assert.deepEqual((await stored('s5')).map(r => r.user_id), [null, user], 'nobody can count as someone else')
  // Claims about the database have to be true.
  await track(null, 's3', 'chat_message_sent', { meetingId: id }); await track(user, 's3', 'join_requested', { meetingId: id })
  await track(user, 's3', 'meeting_created', { meetingId: id }); await track(host, 's3', 'chat_message_sent', { meetingId: 'not-an-id' })
  assert.equal((await stored('s3')).length, 0)
  await d.apply(user, id); await track(user, 's3', 'join_requested', { meetingId: id }, user)
  await d.say(host, id); await track(host, 's3', 'chat_message_sent', { meetingId: id, messageLength: 5 }, host)
  assert.deepEqual((await stored('s3')).map(r => r.user_id), [user, host])
  await refused(as(null, `insert into analytics_events (session_id, event_name, created_at) values ('s4', 'page_view', '2001-01-01')`), denied)
  await refused(as(host, 'select * from analytics_events'), denied)
  for (let i = 0; i < 65; i++) await track(null, 'busy', 'page_view')
  assert.equal((await stored('busy')).length, 60)
  // New visit IDs do not get past the limit for all visitors together.
  await admin(`insert into analytics_events (session_id, event_name) select 'bot' || i, 'page_view' from generate_series(1, 600) i`)
  await track(null, 'fresh', 'page_view'); await track(host, 'member', 'page_view')
  assert.deepEqual([(await stored('fresh')).length, (await stored('member')).length], [0, 1])
  assert.ok((await as(null, 'select get_analytics_summary() as s'))[0].s.eventCounts.page_view > 600)
})

test('notices: each change tells the right person once, and nobody else can see it', async () => {
  const host = await d.person(), id = await d.meeting(host, { seats: 5 }), stranger = await d.person()
  const user = await d.guest(id, host, 'PENDING')
  assert.deepEqual(await unread(host, id), [])
  await d.move(host, id, user, 'CONFIRMED'); await d.move(host, id, user, 'CONFIRMED')
  assert.deepEqual(await unread(user, id), ['approved'])
  for (const other of [host, stranger]) assert.deepEqual(await notices(other, id), [])
  await d.move(user, id, user, 'CANCELLED')
  assert.deepEqual([await unread(user, id), await unread(host, id)], [[], ['left']])
  await d.move(user, id, user, 'PENDING'); await d.move(host, id, user, 'CANCELLED')
  assert.deepEqual(await unread(user, id), ['declined'])
  await d.move(user, id, user, 'PENDING')
  assert.deepEqual(await unread(user, id), [])
  await d.move(user, id, user, 'CANCELLED')
  assert.deepEqual(await unread(host, id), ['left'], 'withdrawing an open request is not news')
  await d.move(user, id, user, 'PENDING'); await d.move(host, id, user, 'CONFIRMED'); await d.move(host, id, user, 'CANCELLED')
  assert.deepEqual(await unread(user, id), ['removed'], 'an ending replaces the unread approval')
  await refused(notices(null, id), denied)
  for (const sql of [`insert into notices (user_id, meeting_id, kind) values ('${user}', '${id}', 'approved')`, 'update notices set read_at = null', 'delete from notices'])
    await refused(as(user, sql), denied)
})

test('notices: changes are compared with what the guest last saw, and disappear when undone', async () => {
  const at = d.soon(48), host = await d.person(), id = await d.meeting(host, { at }), user = await d.guest(id, host), waiting = await d.guest(id, host, 'PENDING')
  await as(user, 'select mark_notices_read(array(select id from notices))')
  const edit = (set, values = []) => as(host, `update meetings set ${set} where id = $1`, [id, ...values])
  await edit(`title = '제목만'`)
  assert.deepEqual(await unread(user, id), [])
  await edit(`meet_at = $2`, [d.soon(50)]); await edit('meet_at = $2, estimated_cost = null', [d.soon(51)])
  const [news] = (await notices(user, id)).filter(n => !n.read_at)
  assert.deepEqual([Date.parse(news.before.meetAt), news.before.estimatedCost, 'location' in news.before], [Date.parse(at), 12000, false])
  assert.deepEqual(await unread(waiting, id), ['changed'])
  await edit('meet_at = $2, estimated_cost = 12000', [at])
  assert.deepEqual(await unread(user, id), [])
  await edit(`location = '탄방동 · 탄방역'`)
  await as(host, 'select cancel_meeting($1, $2)', [id, '몸이 안 좋아요'])
  assert.deepEqual([await unread(user, id), await unread(waiting, id), await unread(host, id)], [['cancelled'], ['cancelled'], []])
})

test('notices: a change that fails or is rolled back leaves none, and a failing notice stops the change', async () => {
  const host = await d.person(), id = await d.meeting(host, { seats: 2 }), [a, b] = [await d.guest(id, host, 'PENDING'), await d.guest(id, host, 'PENDING')]
  await d.move(host, id, a, 'CONFIRMED')
  await refused(d.move(host, id, b, 'CONFIRMED'), /정원/)
  assert.deepEqual(await unread(b, id), [])
  await admin(`alter table notices add constraint broken check (kind <> 'removed') not valid`)
  await refused(d.move(host, id, a, 'CANCELLED'), { code: '23514' })
  assert.equal((await d.request(id, a)).status, 'CONFIRMED')
  await admin('alter table notices drop constraint broken')
})

test('bookmarks and read positions are private, and unread counts follow what was seen', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host), stranger = await d.person()
  const mine = async who => (await as(who, 'select get_my_activity() as a'))[0].a
  const version = async who => (await as(who, 'select get_activity_version() as v'))[0].v
  await as(user, 'insert into bookmarks (user_id, meeting_id) values ($1, $2)', [user, id])
  await refused(as(user, 'insert into bookmarks (user_id, meeting_id) values ($1, $2)', [host, id]), denied)
  assert.deepEqual((await as(host, 'select * from bookmarks')).length, 0)
  assert.equal((await as(host, 'delete from bookmarks returning 1')).length, 0)
  assert.deepEqual((await mine(user)).saved, [id])
  const start = await version(user)
  const first = await d.say(host, id, '하나'); await d.say(host, id, '둘'); await d.say(user, id, '내 말')
  assert.notEqual(await version(user), start)
  assert.equal(await version(user), await version(user))
  assert.deepEqual((await mine(user)).unread, { [id]: 2 })
  await as(user, 'select mark_chat_read($1, $2)', [id, first])
  assert.deepEqual((await mine(user)).unread, { [id]: 1 })
  await as(user, 'select mark_chat_read($1)', [id])
  await as(user, 'select mark_chat_read($1, $2)', [id, first])
  assert.deepEqual((await mine(user)).unread, {}, 'reading never moves back')
  assert.deepEqual((await mine(host)).unread, { [id]: 1 })
  await refused(as(stranger, 'select mark_chat_read($1)', [id]), /확정된 참여자만/)
  assert.deepEqual(await mine(stranger), { notices: [], reasons: {}, saved: [], unread: {} })
  await refused(mine(null), denied)
  await refused(as(user, `update chat_reads set read_at = '2001-01-01'`), denied)
  // Marking someone else's notice does nothing.
  const [{ id: notice }] = await as(user, 'select id from notices where meeting_id = $1', [id])
  await as(stranger, 'select mark_notices_read($1)', [[notice]])
  assert.deepEqual(await unread(user, id), ['approved'])
})

test('block: ends open requests both ways, prevents new ones, and stays secret', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host, 'PENDING'), inside = await d.guest(id, host)
  const back = await d.meeting(user)
  await d.apply(host, back)
  await refused(as(host, 'select block_person($1)', [await d.person()]), /차단할 수 없는/)
  await refused(as(host, 'select block_person($1)', [host]), /차단할 수 없는/)
  await as(host, 'select block_person($1)', [user]); await as(host, 'select block_person($1)', [user])
  assert.deepEqual([(await d.request(id, user)).ended, (await d.request(back, host)).ended], ['declined', 'withdrawn'])
  await refused(d.move(user, id, user, 'PENDING'), /지금은 신청할 수 없는/)
  await refused(d.move(host, back, host, 'PENDING'), /지금은 신청할 수 없는/)
  assert.deepEqual(await as(user, 'select * from blocks'), [])
  assert.deepEqual(await unread(user, id), ['declined'], 'looks like any other declined request')
  await refused(as(user, 'insert into blocks values ($1, $2)', [user, host]), denied)
  await as(host, 'select block_person($1)', [inside])
  assert.equal((await d.request(id, inside)).status, 'CONFIRMED', 'a confirmed seat is a separate decision')
  assert.equal((await as(user, 'delete from blocks returning 1')).length, 0)
  await as(host, 'delete from blocks where blocked_id = $1', [user])
  await d.move(user, id, user, 'PENDING')
})

test('report: only about people and messages the reporter met, once, with a daily limit', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host), stranger = await d.person()
  const message = await d.say(host, id, '나쁜 말')
  const report = async (who, args) => (await as(who, `select report_problem(p_meeting_id => $1, p_reason => 'harassment', ${args}) as id`, [id]))[0].id
  const first = await report(user, `p_message_id => '${message}', p_details => ' 불쾌했어요 '`)
  assert.equal(await report(user, `p_message_id => '${message}'`), first)
  const [row] = await admin('select * from reports where id = $1', [first])
  assert.deepEqual([row.subject_id, row.evidence, row.details, row.status], [host, '나쁜 말', '불쾌했어요', 'open'])
  await refused(report(stranger, `p_message_id => '${message}'`), /신고할 수 없는/)
  await refused(report(stranger, `p_user => '${user}'`), /신고할 수 없는/)
  await refused(report(host, `p_details => ''`), /신고할 수 없는/)
  await refused(report(null, `p_details => ''`), denied)
  await report(stranger, `p_details => '모임 글이 광고예요'`); await report(host, `p_user => '${user}'`)
  assert.deepEqual(await as(user, 'select id, status from reports'), [{ id: first, status: 'open' }])
  for (const column of ['subject_id', 'handler_note', 'evidence', 'reporter_id']) await refused(as(user, `select ${column} from reports`), denied)
  for (const sql of [`update reports set status = 'dismissed'`, 'delete from reports', `insert into reports (reason) values ('spam')`]) await refused(as(user, sql), denied)
  await admin(`insert into reports (reporter_id, reason) select $1, 'spam' from generate_series(1, 9)`, [user])
  await refused(report(user, `p_details => '열한 번째'`), /오늘은 더/)
})

test('attack: values that would break the page for everyone are refused', async () => {
  const host = await d.person(), id = await d.meeting(host)
  for (const at of ['infinity', '-infinity', '290000-01-01', d.soon(24 * 400)]) {
    await refused(d.meeting(host, { at }), /일시를 선택/)
    await refused(as(host, 'update meetings set meet_at = $2 where id = $1', [id, at]), /일시를 선택/)
  }
  await d.meeting(host, { at: d.soon(24 * 364) })
  await refused(d.meeting(host, { title: ' \n\t' }), /제목과 만날 장소/)
  await refused(d.say(host, id, '\n\n'), { code: '23514' })
  await refused(as(host, `update profiles set nickname = ' \n' where id = $1`, [host]), { code: '23514' })
  await refused(as(host, `update profiles set preferred_categories = array_fill('삼겹살'::text, array[5000]) where id = $1`, [host]), { code: '23514' })
})

test('attack: one account cannot flood a chat, the list of meals or a host', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host)
  for (let i = 0; i < 30; i++) await d.say(user, id)
  await refused(d.say(user, id), /너무 빨리/)
  await d.say(host, id) // Others in the same chat are not affected.
  await admin(`update messages set created_at = now() - interval '2 minutes' where sender_id = $1`, [user])
  await d.say(user, id)

  const open = [id]
  while (open.length < 20) open.push(await d.meeting(host))
  await refused(d.meeting(host), /열어 둔 모임이 너무 많아요/)
  await as(host, 'select cancel_meeting($1)', [open.at(-1)])
  await d.meeting(host)

  const eager = await d.person()
  await d.apply(eager, id)
  for (let i = 1; i < 60; i++) { await d.move(eager, id, eager, 'CANCELLED'); await d.move(eager, id, eager, 'PENDING') }
  await d.move(eager, id, eager, 'CANCELLED')
  await refused(d.move(eager, id, eager, 'PENDING'), /너무 많이 신청/)
})

test('attack: no error text tells who blocked whom', async () => {
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host, 'PENDING')
  await as(user, 'select block_person($1)', [host])
  // As if the block had arrived while the host was approving.
  await admin(`alter table meeting_participants disable trigger user`)
  await admin(`update meeting_participants set status = 'PENDING', ended = null where meeting_id = $1`, [id])
  await admin(`alter table meeting_participants enable trigger user`)
  await assert.rejects(d.move(host, id, user, 'CONFIRMED'), e => /지금은 승인할 수 없는/.test(e.message) && !/차단/.test(e.message))
})

test('the access rules look up the caller once, not once per row', async () => {
  const host = await d.person(), id = await d.meeting(host)
  await d.say(host, id)
  const plan = async sql => (await as(host, 'explain (costs off) ' + sql)).map(r => r['QUERY PLAN']).join('\n')
  for (const table of ['messages', 'meeting_participants']) {
    const text = await plan('select * from ' + table)
    assert.ok(!/is_meeting_(member|host)/.test(text), table)
    assert.match(text, /hashed SubPlan/, table)
  }
})

const leave = user => as({ sub: user, amr: [{ method: 'password', timestamp: Math.floor(Date.now() / 1000) }] }, 'select delete_my_account()')
const names = (user, ids) => as(user, 'select * from get_public_profiles($1)', [ids]).then(rows => rows.map(r => r.nickname))
/** Every column in the database that still holds this text. */
async function traces(text) {
  const columns = await admin(`select table_schema || '.' || table_name as t, column_name as c from information_schema.columns join information_schema.tables using (table_schema, table_name)
    where table_schema in ('public', 'private', 'auth') and table_type = 'BASE TABLE'`)
  const found = await Promise.all(columns.map(({ t, c }) => admin(`select 1 from ${t} where "${c}"::text like '%' || $1 || '%' limit 1`, [text]).then(rows => rows.length ? [t + '.' + c] : [])))
  return found.flat()
}

for (const [how, go] of [['in the app', leave], ['in the dashboard', id => admin('delete from auth.users where id = $1', [id])]])
  test(`leaving ${how}: meals to come end with a word to the others, and past ones stay without the person`, async () => {
    const me = await d.person('떠날사람', 'leaver-' + how.length + '@synthetic.invalid'), [a, b, c] = [await d.person(), await d.person(), await d.person()]
    const [hosted, joined, asked, lonely, past, been] = [await d.meeting(me, { seats: 3 }), await d.meeting(a, { seats: 2 }), await d.meeting(a), await d.meeting(me), await d.meeting(me), await d.meeting(a)]
    await d.apply(a, hosted); await d.apply(b, hosted); await d.move(me, hosted, a, 'CONFIRMED')
    await d.apply(me, joined); await d.move(a, joined, me, 'CONFIRMED'); await d.apply(me, asked)
    await d.apply(a, past); await d.move(me, past, a, 'CONFIRMED'); await d.apply(me, been); await d.move(a, been, me, 'CONFIRMED')
    await admin(`update meetings set description = '연락은 010-0000-0000' where id = $1`, [past])
    const said = await d.say(me, been, '제 번호는 비밀이에요'), kept = await d.say(a, past, '맛있었어요')
    await as(me, 'insert into bookmarks (user_id, meeting_id) values ($1, $2)', [me, asked])
    await as(me, `insert into analytics_events (session_id, event_name, user_id) values ('leave', 'page_view', $1)`, [me])
    await as(c, 'select block_person($1)', [me])
    await as(a, `select report_problem($1, 'harassment', '', $2, $3)`, [been, me, said])
    await as(me, `select report_problem($1, 'spam')`, [joined])
    await backdate(past); await backdate(been)

    await go(me)
    // Those who were coming are told, with a reason. The free seat can be taken again.
    assert.deepEqual([(await d.row(hosted)).status, await unread(a, hosted), await unread(b, hosted)], ['CLOSED', ['cancelled'], ['cancelled']])
    assert.deepEqual(await as(a, 'select reason from meeting_cancellations where meeting_id = $1', [hosted]), [{ reason: '호스트가 이음을 떠났어요.' }])
    assert.deepEqual([(await d.row(joined)).status, (await d.row(joined)).confirmed_count, await unread(a, joined)], ['OPEN', 0, ['left']])
    assert.equal((await admin(`select 1 from meeting_participants where meeting_id = $1`, [asked])).length, 0)
    assert.equal(await d.row(lonely), undefined, 'nobody else was in it')
    // Past meals stay for the others, with a name that says it.
    const { host_id: nobody, description, status, confirmed_count } = await d.row(past)
    assert.deepEqual([await names(a, [nobody]), description, status, confirmed_count], [['탈퇴한 이웃'], '', 'OPEN', 1])
    assert.deepEqual((await as(a, 'select id from messages where meeting_id = $1', [past])), [{ id: kept }])
    const [seat] = await as(a, 'select user_id, status from meeting_participants where meeting_id = $1', [been])
    assert.deepEqual([seat.status, await names(a, [seat.user_id])], ['CONFIRMED', ['탈퇴한 이웃']])
    assert.deepEqual(await names(a, (await notices(a, joined)).map(n => n.actor_id)), ['탈퇴한 이웃'])
    // A report keeps its evidence. Everything else about the person is gone, in every table.
    assert.deepEqual((await admin('select evidence, reporter_id, status, subject_id from reports where meeting_id = $1', [been])), [{ evidence: '제 번호는 비밀이에요', reporter_id: a, status: 'open', subject_id: nobody }])
    for (const text of [me, '떠날사람', 'leaver-' + how.length, '010-0000-0000']) assert.deepEqual(await traces(text), [], text)
    assert.deepEqual(await traces('제 번호는'), ['public.reports.evidence'])
    // A login that has not run out yet can do nothing in the name of nobody.
    await refused(d.meeting(me), { code: '23503' })
    assert.deepEqual(await as(me, 'select * from profiles'), [])
    // The others go on as before.
    const next = await d.person(); await d.apply(next, joined); await d.move(a, joined, next, 'CONFIRMED')
    await go(a); await go(b)
    assert.equal((await admin('select 1 from profiles where id = $1', [a])).length, 0)
  })

test('leaving: only the own account, only right after a login, and nothing stays of someone who shared nothing', async () => {
  const [me, other] = [await d.person(), await d.person()], before = Math.floor(Date.now() / 1000) - 400
  for (const claims of [me, { sub: me, amr: [] }, { sub: me, amr: [{ method: 'password', timestamp: before }] }, { sub: me, amr: [{ method: 'password', timestamp: before }, { method: 'token_refresh', timestamp: before + 400 }] }])
    await refused(as(claims, 'select delete_my_account()'), /비밀번호를 다시/)
  await refused(as(null, 'select delete_my_account()'), denied)
  await refused(as(me, 'update meetings set host_id = $1', [other]), denied)
  const count = async () => (await admin('select count(*)::int as n from profiles'))[0].n, all = await count()
  await leave(me)
  assert.deepEqual([await count(), (await admin('select 1 from auth.users where id = $1', [other])).length], [all - 1, 1])
})

test('leaving: when one part fails, the account and its meals are still there', async () => {
  const me = await d.person(), id = await d.meeting(me), user = await d.guest(id, me)
  await admin(`create function public.broken() returns trigger language plpgsql as $$ begin raise exception 'broken'; end $$;`)
  await admin('create trigger broken before delete on public.profiles for each row execute function public.broken()')
  await refused(leave(me), /broken/)
  await admin('drop function public.broken() cascade')
  assert.deepEqual([(await d.row(id)).status, (await d.row(id)).host_id, (await d.request(id, user)).status, await unread(user, id)], ['OPEN', me, 'CONFIRMED', ['approved']])
  await leave(me)
  assert.deepEqual(await unread(user, id), ['cancelled'])
})

test('terms: a person records their own agreement once, for a version that is in force', async () => {
  const [me, other] = [await d.person(), await d.person()], mine = 'select version::text, agreed_at from agreements'
  await as(me, "select agree_to_terms('2026-12-23')")
  const [first] = await as(me, mine)
  assert.equal(first.version, '2026-12-23')
  await as(me, "select agree_to_terms('2026-12-23')")
  assert.deepEqual(await as(me, mine), [first], 'the first time stays')
  for (const version of ['2020-01-01', '2999-01-01', 'infinity', null]) await refused(as(me, 'select agree_to_terms($1)', [version]), /약관을 다시 확인/)
  assert.deepEqual(await as(other, mine), [])
  await refused(as(null, mine), denied)
  await refused(as(null, "select agree_to_terms('2026-12-23')"), denied)
  for (const sql of ["insert into agreements (user_id, version) values (auth.uid(), '2026-12-01')", "update agreements set agreed_at = '2001-01-01'", 'delete from agreements'])
    await refused(as(me, sql), denied)
  await leave(me)
  assert.equal((await admin('select 1 from agreements where user_id = $1', [me])).length, 0)
})

test('questions: the answer reaches whoever asked, and nobody else', async () => {
  const [me, other] = [await d.person(), await d.person()]
  const ask = async (who, text = '질문이에요') => (await as(who, "select send_inquiry('other', $1) as id", [text]))[0].id
  const read = (who, ids = []) => as(who, 'select id, content, answer from get_inquiries($1)', [ids])
  const fresh = who => as(who, "select id from inquiries where state = 'answered'").then(rows => rows.length)
  const mine = await ask(me, '  계정이 안 돼요  '), guest = await ask(null)
  assert.deepEqual(await read(me), [{ id: mine, content: '계정이 안 돼요', answer: null }])
  assert.deepEqual([await fresh(me), await read(null), await read(other, [mine]), await read(null, [mine])], [0, [], [], []])
  // The dashboard only fills in the answer.
  await admin("update inquiries set answer = ' 고쳤어요 ' where id = any($1)", [[mine, guest]])
  assert.deepEqual([await fresh(me), await fresh(other)], [1, 0])
  assert.equal((await read(me))[0].answer, '고쳤어요')
  assert.equal(await fresh(me), 0, 'seen')
  await admin("update inquiries set answer = '한 번 더 고쳤어요' where id = $1", [mine])
  assert.equal(await fresh(me), 1, 'a corrected answer is new again')
  assert.deepEqual((await read(null, [guest, mine])).map(r => r.answer), ['고쳤어요'])
  await admin("update inquiries set answer = '' where id = $1", [guest])
  assert.deepEqual(await admin('select state, answered_at from inquiries where id = $1', [guest]), [{ state: 'open', answered_at: null }])
  // Nothing around the functions.
  for (const who of [me, null]) for (const sql of ['select content from inquiries', "insert into inquiries (topic, content) values ('other', 'x')", "update inquiries set answer = 'x'", 'delete from inquiries'])
    await refused(as(who, sql), denied)
  await refused(ask(me, '   '), { code: '23514' }); await refused(ask(me, '가'.repeat(1001)), { code: '23514' })
  // One person and all visitors together have their own limits.
  for (let i = 0; i < 4; i++) await ask(me)
  await refused(ask(me), /하루에 다섯 번/)
  await ask(other)
  for (let i = 0; i < 29; i++) await ask(null)
  await refused(ask(null), /문의가 많아요/)
  await admin('delete from inquiries where user_id is null')
  await leave(me)
  assert.equal((await admin('select 1 from inquiries where id = $1', [mine])).length, 0)
})

test('old records: only what is past its period goes, and an open report never does', async () => {
  const [host, gone] = [await d.person(), await d.person()], id = await d.meeting(host), user = await d.guest(id, host)
  await d.apply(gone, id); await d.move(host, id, gone, 'CONFIRMED')
  const report = async (who, about) => (await as(who, "select report_problem($1, 'unsafe', '', $2) as id", [id, about]))[0].id
  const [old, recent, open] = [await report(user, gone), await report(user, host), await report(host, user)]
  // A report handled in the dashboard gets its time by itself, and loses it when it is opened again.
  const handled = async r => (await admin('select handled_at from reports where id = $1', [r]))[0]?.handled_at
  for (const r of [old, recent, open]) await admin("update reports set status = 'resolved' where id = $1", [r])
  const time = await handled(recent)
  assert.ok(time)
  await admin("update reports set handler_note = 'x', handled_at = null where id = $1", [recent])
  assert.deepEqual(await handled(recent), time)
  await admin("update reports set status = 'reviewing' where id = $1", [open])
  assert.equal(await handled(open), null)
  await leave(gone)
  const [{ subject_id: left }] = await admin('select subject_id from reports where id = $1', [old])
  await admin('delete from meeting_participants where user_id = $1', [left])
  await admin('delete from notices where actor_id = $1', [left]) // The host was told that they left.

  await admin('alter table reports disable trigger user')
  await admin("update reports set handled_at = now() - interval '91 days' where id = $1", [old])
  await admin("update reports set handled_at = now() - interval '89 days' where id = $1", [recent])
  await admin("update reports set created_at = now() - interval '5 years' where id = $1", [open])
  await admin('alter table reports enable trigger user')
  await admin("update private.participation_log set created_at = now() - interval '181 days' where meeting_id = $1 and user_id = $2", [id, user])
  await admin("insert into analytics_events (session_id, event_name, created_at) values ('old', 'page_view', now() - interval '181 days'), ('new', 'page_view', now() - interval '179 days')")
  for (const [topic, days] of [['bug', 91], ['account', 89], ['privacy', null]])
    await admin(`insert into inquiries (topic, content, answer, created_at, answered_at) values ($1, 'x', case when $2::int > 0 then 'y' end, now() - interval '1 year', now() - make_interval(days => $2::int))`, [topic, days])
  const history = async who => (await admin('select 1 from private.participation_log where meeting_id = $1 and user_id = $2', [id, who])).length, rows = await history(user)
  const [{ done }] = await admin('select private.purge_old_records() as done')
  assert.deepEqual(done, { reports: 1, history: rows, inquiries: 1, events: 1 })
  assert.deepEqual([await handled(old), !!(await handled(recent)), await handled(open), await history(user)], [undefined, true, null, 0])
  assert.deepEqual((await admin('select topic from inquiries where user_id is null order by topic')).map(r => r.topic), ['account', 'privacy'], 'an open question stays')
  assert.deepEqual((await admin("select session_id from analytics_events where session_id in ('old', 'new')")).map(e => e.session_id), ['new'])
  assert.equal((await admin('select 1 from profiles where id = $1', [left])).length, 0, 'nothing refers to them any more')
  assert.equal((await admin('select 1 from profiles where id = any($1)', [[host, user]])).length, 2)
  assert.deepEqual((await admin('select private.purge_old_records() as done'))[0].done, { reports: 0, history: 0, inquiries: 0, events: 0 })
  for (const who of [null, host]) await refused(as(who, 'select private.purge_old_records()'), denied)
})

test('access review: visitors and members hold exactly these rights, even with open defaults', async () => {
  const rights = await admin(`
    select grantee || ' ' || lower(privilege_type) || ' ' || table_name as r from information_schema.role_table_grants
      where table_schema in ('public', 'private') and grantee in ('anon', 'authenticated', 'PUBLIC')
    union select grantee || ' ' || lower(privilege_type) || ' ' || table_name || '(' || string_agg(column_name, ',' order by column_name) || ')'
      from information_schema.column_privileges c where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')
        and not exists (select 1 from information_schema.role_table_grants t where (t.grantee, t.table_name, t.privilege_type) = (c.grantee, c.table_name, c.privilege_type))
      group by grantee, privilege_type, table_name
    order by 1`)
  assert.deepEqual(rights.map(r => r.r), [
    'anon insert analytics_events(event_name,properties,session_id,user_id)', 'anon select meeting_participants(meeting_id,status)', 'anon select meetings',
    'authenticated delete blocks', 'authenticated delete bookmarks',
    'authenticated insert analytics_events(event_name,properties,session_id,user_id)', 'authenticated insert bookmarks(meeting_id,user_id)',
    'authenticated insert meeting_participants(meeting_id,user_id)',
    'authenticated insert meetings(description,estimated_cost,host_id,location,max_participants,meet_at,menu_category,title)',
    'authenticated insert messages(content,meeting_id,sender_id)',
    'authenticated select agreements', 'authenticated select blocks', 'authenticated select bookmarks', 'authenticated select chat_reads', 'authenticated select inquiries(id,state)', 'authenticated select meeting_cancellations',
    'authenticated select meeting_participants', 'authenticated select meetings', 'authenticated select messages', 'authenticated select notices',
    'authenticated select profiles', 'authenticated select reports(created_at,id,meeting_id,reason,status)',
    'authenticated update meeting_participants(joined_at,status)',
    'authenticated update meetings(description,estimated_cost,location,max_participants,meet_at,menu_category,title)',
    'authenticated update profiles(bio,nickname,preferred_area,preferred_categories)'])
  const callable = role => admin(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and has_function_privilege('${role}', p.oid, 'execute') order by 1`).then(rows => rows.map(r => r.proname))
  assert.deepEqual(await callable('anon'), ['get_analytics_summary', 'get_inquiries', 'get_public_profiles', 'send_inquiry'])
  assert.deepEqual(await callable('authenticated'), ['agree_to_terms', 'block_person', 'cancel_meeting', 'delete_my_account', 'get_activity_version', 'get_analytics_summary', 'get_inquiries', 'get_my_activity',
    'get_public_profiles', 'is_meeting_host', 'is_meeting_member', 'mark_chat_read', 'mark_notices_read', 'my_meetings', 'report_problem', 'send_inquiry'])
  assert.deepEqual(await admin(`select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'private') and relkind = 'r' and not relrowsecurity`), [])
  assert.deepEqual(await admin(`select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and not coalesce('search_path=""' = any (proconfig), false)`), [])
  assert.deepEqual(await admin(`select tablename from pg_publication_tables where pubname = 'supabase_realtime'`), [{ tablename: 'messages' }])
})
