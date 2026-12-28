import test from 'node:test'
import assert from 'node:assert/strict'
import { observeCurrentUser } from '../src/features/auth/observeCurrentUser.ts'
import { createChatState, mergeMessages, updateChatState } from '../src/features/chat/chatState.ts'
import { chatDraftKey, readChatDraft, writeChatDraft } from '../src/features/chat/chatDraft.ts'

function authHarness() {
  let listener
  let resolve
  let reject
  let unsubscribed = 0
  const initial = new Promise((ok, fail) => {
    resolve = ok
    reject = fail
  })
  const seen = []
  const stop = observeCurrentUser({
    getCurrentUser: () => initial,
    onAuthChange: (callback) => {
      listener = callback
      return () => { unsubscribed++ }
    },
  }, (user) => seen.push(user))
  return { emit: (user) => listener(user), resolve, reject, seen, stop, unsubscribed: () => unsubscribed }
}

const alice = { id: 'alice', email: 'alice@example.invalid' }
const bob = { id: 'bob', email: 'bob@example.invalid' }

test('initial auth read works when no newer event arrived', async () => {
  const auth = authHarness()
  auth.resolve(alice)
  await Promise.resolve()
  assert.deepEqual(auth.seen, [alice])
  auth.stop()
})

test('old auth read cannot undo a login, account switch or logout', async () => {
  const auth = authHarness()
  auth.emit(bob)
  auth.emit(null)
  auth.resolve(alice)
  await Promise.resolve()
  assert.deepEqual(auth.seen, [bob, null])
  auth.stop()
})

test('failed initial auth read cannot clear a newer login', async () => {
  const auth = authHarness()
  auth.emit(bob)
  auth.reject(new Error('temporary connection failure'))
  await Promise.resolve()
  assert.deepEqual(auth.seen, [bob])
  auth.stop()
})

test('auth read failure settles as logged out if there is no event', async () => {
  const auth = authHarness()
  auth.reject(new Error('temporary connection failure'))
  await Promise.resolve()
  assert.deepEqual(auth.seen, [null])
  auth.stop()
})

test('auth cleanup ignores callbacks and pending reads', async () => {
  const auth = authHarness()
  auth.stop()
  auth.resolve(alice)
  auth.emit(bob)
  await Promise.resolve()
  assert.equal(auth.unsubscribed(), 1)
  assert.deepEqual(auth.seen, [])
})

const msg = (id, room, createdAt) => ({ id, meetingId: room, senderId: 'alice', content: 'hello', createdAt })
test('chat message merge deduplicates, sorts, and rejects cross-room messages', () => {
  const later = msg('b', 'one', '2026-01-01T00:00:10Z')
  const earlier = msg('a', 'one', '2026-01-01T00:00:00Z')
  const wrong = msg('c', 'two', '2026-01-01T00:00:00Z')
  const messages = mergeMessages([later], [later, wrong, earlier, earlier], 'one')
  assert.deepEqual(messages, [earlier, later])
  assert.strictEqual(mergeMessages(messages, [wrong, later], 'one'), messages)
})

test('old chat scope cannot mutate the new room, account, or reopened identical scope', () => {
  const original = createChatState('one', 'alice')
  const update = (state) => ({ ...state, messages: [msg('a', 'one', '2026-01-01T00:00:00Z')] })
  assert.equal(updateChatState(original, original.scope, update).messages.length, 1)
  for (const next of [
    createChatState('two', 'alice'),
    createChatState('one', 'bob'),
    createChatState('one', 'alice'),
  ]) {
    assert.strictEqual(updateChatState(next, original.scope, update), next)
    assert.deepEqual(next.messages, [])
    assert.equal(next.loadState, 'loading')
  }
})

test('chat drafts do not leak between different users, rooms, or legacy unowned keys', () => {
  const data = new Map([['ieum.draft.chat.one', 'legacy private text']])
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, text) => data.set(key, text),
    removeItem: (key) => data.delete(key),
  }
  assert.equal(readChatDraft('one', 'alice', storage), '')
  writeChatDraft('one', 'alice', 'alice private draft', storage)
  assert.equal(readChatDraft('one', 'alice', storage), 'alice private draft')
  assert.equal(readChatDraft('one', 'bob', storage), '')
  assert.equal(readChatDraft('two', 'alice', storage), '')
  writeChatDraft('one', 'alice', '', storage)
  assert.equal(readChatDraft('one', 'alice', storage), '')
  assert.notEqual(chatDraftKey('a.b', 'c'), chatDraftKey('b', 'c.a'))
})
