// Rules of the mock data layer. Needs only the project's own packages.
// From the repository root: node --test ieum-review/tests/rules.test.mjs
import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

let vite, review
const stored = new Map()
globalThis.sessionStorage = {
  getItem: key => stored.get(key) ?? null,
  setItem: (key, value) => { stored.set(key, String(value)) },
  removeItem: key => { stored.delete(key) },
  key: i => [...stored.keys()][i] ?? null,
  get length() { return stored.size },
}

before(async () => {
  vite = await createServer({
    root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
  })
  review = await vite.ssrLoadModule('/review.ts')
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
  assert.equal(requestOf('pork', 'min').denied, true)
  review.switchUser('min')
  await review.meetings.requestJoin('pork', 'min')
  assert.equal(requestOf('pork', 'min').status, 'PENDING')
  assert.ok(!requestOf('pork', 'min').denied)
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

test('guest bookmarks survive login but never pass between accounts', () => {
  review.switchUser('')
  review.bookmark('pork')
  review.switchUser('min')
  assert.deepEqual(review.snapshot().saved, ['pork'])
  review.switchUser('ji')
  assert.deepEqual(review.snapshot().saved, [])
})

test('restarting restores the samples, keeps the account and clears drafts', async () => {
  const drafts = await vite.ssrLoadModule('/drafts.ts')
  drafts.saveDraft('chat/min/pork', '작성 중')
  review.bookmark('pork')
  await review.meetings.requestJoin('pork', 'min')
  review.resetDemo()
  assert.equal(review.snapshot().user, 'min')
  assert.equal(requestOf('pork', 'min'), undefined)
  assert.deepEqual(review.snapshot().saved, [])
  assert.equal(drafts.readDraft('chat/min/pork'), undefined)
  assert.ok(review.snapshot().meals.every(m => Date.parse(m.meetAt) > Date.now()))
})
