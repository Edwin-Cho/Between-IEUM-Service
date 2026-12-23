// Deleting an account on real login and with others acting at the same moment. Supabase on this computer only: every run makes new people.
//   node --test ieum-review/tests/integration/leaving.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { address, mail, settings, skip } from './inbox.mjs'

const password = 'long enough', browser = () => createClient(settings.url, settings.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
const ok = ({ data, error }) => { if (error) throw Object.assign(Error(error.message), error); return data }
async function person(nickname) {
  const client = browser(), email = address()
  ok(await client.auth.signUp({ email, password, options: { data: { nickname } } }))
  const { user } = ok(await client.auth.verifyOtp({ email, token: (await mail(email)).code, type: 'email' }))
  return { client, email, id: user.id, nickname }
}
const meal = async (host, seats = 2) => ok(await host.client.from('meetings').insert({ host_id: host.id, title: '떠나는 모임', menu_category: '전골', location: '둔산동 · 시험 장소',
  meet_at: new Date(Date.now() + 864e5).toISOString(), max_participants: seats }).select().single()).id
const apply = (p, id) => p.client.from('meeting_participants').insert({ meeting_id: id, user_id: p.id })
const move = (actor, id, p, status) => actor.client.from('meeting_participants').update({ status }).eq('meeting_id', id).eq('user_id', p.id).select()
const leave = p => p.client.rpc('delete_my_account')
const row = async (p, id) => ok(await p.client.from('meetings').select().eq('id', id))[0]
const names = async (p, ids) => ok(await p.client.rpc('get_public_profiles', { p_ids: ids })).map(x => x.nickname)
const typedAt = async client => JSON.parse(Buffer.from((await client.auth.getSession()).data.session.access_token.split('.')[1], 'base64url')).amr.map(a => a.timestamp)

test('a renewed login does not count as typing the password, and other devices are signed out', { skip, timeout: 60_000 }, async () => {
  const me = await person('두기기'), phone = browser()
  ok(await phone.auth.signInWithPassword({ email: me.email, password }))
  const typed = await typedAt(phone)
  await new Promise(resolve => setTimeout(resolve, 2100))
  ok(await phone.auth.refreshSession())
  assert.deepEqual(await typedAt(phone), typed)
  ok(await leave(me))
  assert.ok((await phone.auth.getUser()).error.status < 500 && (await phone.auth.refreshSession()).error, 'the other device has no login any more')
  // Its last token still lives for a while. It can do nothing with it.
  assert.equal((await phone.from('meetings').insert({ host_id: me.id, title: '유령', menu_category: '전골', location: '둔산동 · 시험', meet_at: new Date(Date.now() + 864e5).toISOString(), max_participants: 2 })).error.code, '23503')
  assert.equal((await browser().auth.signInWithPassword({ email: me.email, password })).error.code, 'invalid_credentials')
  // The address is free for a new start.
  ok(await browser().auth.signUp({ email: me.email, password, options: { data: { nickname: '새출발' } } }))
})

test('leaving while someone applies, or is approved, always ends in one clear state', { skip, timeout: 90_000 }, async () => {
  const guest = await person('손님')
  for (let round = 0; round < 4; round++) {
    const host = await person('호스트' + round), id = await meal(host, 3), already = await person('먼저온이' + round)
    ok(await apply(already, id))
    const [left, applied] = await Promise.all([leave(host), apply(guest, id)])
    assert.equal(left.error, null, left.error?.message)
    const now = await row(guest, id)
    assert.deepEqual([now.status, await names(guest, [now.host_id])], ['CLOSED', ['탈퇴한 이웃']])
    if (applied.error) assert.match(applied.error.message, /종료된|찾을 수 없어요/)
    for (const p of [already, ...applied.error ? [] : [guest]]) assert.equal(ok(await p.client.from('notices').select('kind').eq('meeting_id', id).eq('kind', 'cancelled')).length, 1)
  }
  for (let round = 0; round < 4; round++) {
    const host = await person('남는이' + round), id = await meal(host), me = await person('가는이' + round)
    ok(await apply(me, id))
    const [left] = await Promise.all([leave(me), move(host, id, me, 'CONFIRMED')])
    assert.equal(left.error, null, left.error?.message)
    const now = await row(host, id)
    assert.deepEqual([now.status, now.confirmed_count], ['OPEN', 0], 'the seat is free')
    assert.deepEqual(ok(await host.client.from('meeting_participants').select('id').eq('meeting_id', id).neq('status', 'CANCELLED')), [])
  }
})
