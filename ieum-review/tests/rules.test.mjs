// Rules of the mock data layer. Needs only the project's own packages.
// From the repository root: node --test ieum-review/tests/rules.test.mjs
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let vite, review, schedule
function storage() {
  const stored = new Map()
  return {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, String(value)) },
    removeItem: key => { stored.delete(key) },
    key: i => [...stored.keys()][i] ?? null,
    get length() { return stored.size },
  }
}
for (const name of ['sessionStorage', 'localStorage']) Object.defineProperty(globalThis, name, { value: storage(), configurable: true })

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  review = await vite.ssrLoadModule('/review.ts')
  schedule = await vite.ssrLoadModule('/schedule.ts')
})
after(() => vite.close())
beforeEach(() => { review.switchUser('min'); review.resetDemo() })

const requestOf = (meal, user) => review.snapshot().requests.find(p => p.meetingId === meal && p.userId === user)
async function decide(meal, host, user, status) {
  review.switchUser(host)
  return review.meetings.setParticipantStatus(requestOf(meal, user).id, status)
}

test('a declined diner can apply again and be approved', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await decide('pork', 'ji', 'min', 'CANCELLED')
  assert.equal(requestOf('pork', 'min').ended, 'declined')
  review.switchUser('min')
  await review.meetings.requestJoin('pork', 'min')
  assert.equal(requestOf('pork', 'min').status, 'PENDING')
  assert.equal(requestOf('pork', 'min').ended, undefined)
  await decide('pork', 'ji', 'min', 'CONFIRMED')
  assert.equal(requestOf('pork', 'min').status, 'CONFIRMED')
})

test('a cancelled request can never be approved directly', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await review.meetings.cancelJoin('pork', 'min')
  await assert.rejects(decide('pork', 'ji', 'min', 'CONFIRMED'))
})

test('the last seat goes to one diner only', async () => {
  await review.meetings.requestJoin('pork', 'min')
  review.switchUser('sky')
  await review.meetings.requestJoin('pork', 'sky')
  await decide('pork', 'ji', 'min', 'CONFIRMED')
  await assert.rejects(decide('pork', 'ji', 'sky', 'CONFIRMED'), /정원/)
})

test('duplicate requests, joining your own meal and acting for someone else are refused', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await assert.rejects(review.meetings.requestJoin('pork', 'min'))
  await assert.rejects(review.meetings.requestJoin('bossam', 'sky'))
  review.switchUser('ji')
  await assert.rejects(review.meetings.requestJoin('pork', 'ji'))
})

test('only the host and confirmed diners can read or write chat', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await assert.rejects(review.chat.sendMessage('pork', 'min', '안녕하세요'))
  await decide('pork', 'ji', 'min', 'CONFIRMED')
  review.switchUser('min')
  await review.chat.sendMessage('pork', 'min', '안녕하세요')
  await review.meetings.cancelJoin('pork', 'min')
  await assert.rejects(review.chat.listMessages('pork'))
})

test('bookmarks belong to one account, and guest bookmarks join it at login', async () => {
  const saved = user => JSON.parse(localStorage.getItem('ieum.review.bookmarks.v1'))[user] ?? []
  await review.bookmarks.set('min', 'bossam', true)
  review.switchUser('')
  await review.bookmarks.set('', 'pork', true)
  review.switchUser('min')
  assert.deepEqual(saved('min'), ['pork', 'bossam'])
  assert.deepEqual(saved(''), [])
  review.switchUser('ji')
  assert.deepEqual(saved('ji'), [])
  await assert.rejects(review.bookmarks.set('min', 'pork', false))
  assert.deepEqual(JSON.parse(localStorage.getItem('ieum.review.bookmarks.v1')).min, ['pork', 'bossam'])
})

test('restarting restores the samples, keeps the account and clears drafts', async () => {
  const drafts = await vite.ssrLoadModule('/drafts.ts')
  drafts.saveDraft('chat/min/pork', '작성 중')
  await review.bookmarks.set('min', 'pork', true)
  await review.meetings.requestJoin('pork', 'min')
  review.resetDemo()
  assert.equal(review.snapshot().user, 'min')
  assert.equal(requestOf('pork', 'min'), undefined)
  assert.deepEqual(review.snapshot().saved, [])
  assert.equal(localStorage.getItem('ieum.review.bookmarks.v1'), '{}')
  assert.equal(drafts.readDraft('chat/min/pork'), undefined)
  assert.ok(review.snapshot().meals.every(m => Date.parse(m.meetAt) > Date.now()))
})

const news = user => review.snapshot().notices.filter(n => n.userId === user && !n.readAt)
const draftOf = (id, change) => ({ ...review.snapshot().meals.find(m => m.id === id), ...change })
const later = (id, hours) => new Date(Date.parse(review.snapshot().meals.find(m => m.id === id).meetAt) + hours * 36e5).toISOString()

test('removing a guest frees the seat, closes chat and tells only that guest', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await decide('pork', 'ji', 'min', 'CONFIRMED')
  review.switchUser('sky')
  await assert.rejects(review.meetings.setParticipantStatus(requestOf('pork', 'min').id, 'CANCELLED'), 'only the host may remove')
  await decide('pork', 'ji', 'min', 'CANCELLED')
  assert.equal(requestOf('pork', 'min').ended, 'removed')
  assert.equal((await review.meetings.getById('pork')).status, 'OPEN')
  assert.deepEqual(news('min').map(n => n.kind), ['removed'], 'an unread approval is replaced')
  assert.equal(news('sky').length, 0)
  review.switchUser('min')
  await assert.rejects(review.chat.listMessages('pork'))
  await review.meetings.requestJoin('pork', 'min')
  assert.equal(news('min').length, 0, 'applying again settles the old news')
})

test('cancelling needs the host and a reason, tells everyone, and is final', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await assert.rejects(review.meetings.cancel('pork', '일정'))
  review.switchUser('ji')
  await assert.rejects(review.meetings.cancel('pork', '  '))
  await review.meetings.cancel('pork', ' 일정이 생겼어요 ')
  const meal = await review.meetings.getById('pork')
  assert.deepEqual([meal.status, meal.cancelReason], ['CLOSED', '일정이 생겼어요'])
  assert.deepEqual(news('min').map(n => n.kind), ['cancelled'])
  await assert.rejects(review.meetings.cancel('pork', '또'))
  await assert.rejects(review.meetings.update('pork', draftOf('pork', { title: '다시' })))
  await assert.rejects(review.meetings.setParticipantStatus(requestOf('pork', 'min').id, 'CONFIRMED'))
  review.switchUser('sky')
  await assert.rejects(review.meetings.requestJoin('pork', 'sky'))
})

test('a meal nobody joined can be cancelled without a reason', async () => {
  review.switchUser('ji')
  await review.meetings.cancel('pork', '')
  assert.equal((await review.meetings.getById('pork')).status, 'CLOSED')
})

test('a cancelled meal keeps its chat readable but closed to new messages', async () => {
  review.switchUser('sky')
  await review.meetings.cancel('chicken', '식당 사정')
  assert.equal((await review.chat.listMessages('chicken')).length, 3)
  await assert.rejects(review.chat.sendMessage('chicken', 'sky', '안녕하세요'))
})

test('edits notify applicants once, compared with what they last saw', async () => {
  const start = review.snapshot().meals.find(m => m.id === 'chicken').meetAt
  review.switchUser('sky')
  await review.meetings.update('chicken', draftOf('chicken', { title: '새 제목' }))
  assert.equal(news('min').length, 0, 'a new title changes no terms')
  await review.meetings.update('chicken', draftOf('chicken', { meetAt: later('chicken', 1) }))
  await review.meetings.update('chicken', draftOf('chicken', { meetAt: later('chicken', 1), location: '새 장소' }))
  assert.equal(news('min').length, 1)
  assert.deepEqual(news('min')[0].before, { meetAt: start, location: '탄방역 2번 출구' })
  assert.equal(news('sky').length, 0, 'the host is not told about their own edit')
  await review.meetings.update('chicken', draftOf('chicken', { meetAt: start, location: '탄방역 2번 출구' }))
  assert.equal(news('min').length, 0, 'undoing the edit withdraws the notice')
})

test('the host hears when a confirmed guest leaves, but not when a request is withdrawn', async () => {
  await review.meetings.requestJoin('pork', 'min')
  await review.meetings.cancelJoin('pork', 'min')
  assert.equal(news('ji').length, 0)
  await review.meetings.cancelJoin('chicken', 'min')
  assert.deepEqual(news('sky').map(n => [n.kind, n.actorId]), [['left', 'min']])
})

test('notices can only be read by their owner', async () => {
  await review.meetings.cancelJoin('chicken', 'min')
  const [notice] = news('sky')
  await assert.rejects(review.notices.markRead('sky', [notice.id]))
  await review.notices.markRead('min', [notice.id])
  assert.equal(news('sky').length, 1)
  review.switchUser('sky')
  await review.notices.markRead('sky', [notice.id])
  assert.equal(news('sky').length, 0)
})

test('meals clash when they start less than two hours apart', () => {
  const at = Date.parse('2027-01-10T10:00:00Z')
  const meal = (id, minutes, status = 'OPEN') => ({ id, status, meetAt: new Date(at + minutes * 6e4).toISOString() })
  const agenda = [meal('before', -119), meal('same', 0), meal('limit', 120), meal('over', 30, 'CLOSED')]
  assert.deepEqual(schedule.clashes(agenda, at).map(m => m.id), ['before', 'same'])
  assert.deepEqual(schedule.clashes(agenda, at, 'same').map(m => m.id), ['before'])
  assert.deepEqual(schedule.clashes(agenda, NaN), [])
})

test('the same moment written differently is not a change', () => {
  const now = { meetAt: '2027-01-10T10:00:00+00:00', location: '역', estimatedCost: null }
  assert.deepEqual(schedule.outdated({ meetAt: '2027-01-10T10:00:00.000Z', location: '역' }, now), {})
})
