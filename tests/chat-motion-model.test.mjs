import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createChatState, failChatHistory, ingestChatMessages, mergeMessages } from '../src/features/chat/chatState.ts'
import { chatMessageDelta, isChatAtBottom } from '../src/features/chat/chatScrollModel.ts'

const msg = (id, at = '2027-01-01T12:00:00.000Z', meetingId = 'room') =>
  ({ id, meetingId, senderId: id.startsWith('mine') ? 'me' : 'peer', createdAt: at, content: id })

test('history/catch-up stays motionless; live/send merge only genuinely new IDs', () => {
  const initial = createChatState('room', 'me')
  const beforeSnapshot = ingestChatMessages(initial, [msg('early')], 'live')
  assert.deepEqual(beforeSnapshot.entryMessageIds, [])
  const ready = { ...ingestChatMessages(beforeSnapshot, [msg('old')], 'history'), loadState: 'ready', connection: 'live' }
  assert.deepEqual(ready.entryMessageIds, [])
  const live = ingestChatMessages(ready, [msg('peer-new'), msg('peer-new'), msg('wrong', undefined, 'other')], 'live')
  assert.deepEqual(live.entryMessageIds, ['peer-new'])
  assert.equal(live.messages.filter(m => m.id === 'peer-new').length, 1)
  assert.strictEqual(ingestChatMessages(live, [msg('peer-new')], 'live'), live)

  const sent = ingestChatMessages(live, [msg('mine-new')], 'send')
  assert.deepEqual(sent.entryMessageIds, ['peer-new', 'mine-new'])
  assert.strictEqual(ingestChatMessages(sent, [msg('mine-new')], 'live'), sent)
  const catchingUp = { ...sent, motionReady: false, entryMessageIds: [] }
  const catchupEvent = ingestChatMessages(catchingUp, [msg('catchup-event')], 'live')
  const refreshed = ingestChatMessages(catchupEvent, [msg('catchup-snapshot')], 'history')
  assert.deepEqual(refreshed.entryMessageIds, [])
  assert.ok(refreshed.motionReady)
})

test('equal timestamp uses stable ID order, new delta excludes first hydration and duplicates', () => {
  const rows = mergeMessages([msg('z')], [msg('a'), msg('z'), msg('b')], 'room')
  assert.deepEqual(rows.map(m => m.id), ['a','b','z'])
  const initial = chatMessageDelta(null, rows)
  assert.equal(initial.initial, true)
  assert.deepEqual(initial.added, [])
  const changed = chatMessageDelta(initial.ids, mergeMessages(rows, [msg('z'), msg('c')], 'room'))
  assert.equal(changed.initial, false)
  assert.deepEqual(changed.added.map(m => m.id), ['c'])
  assert.ok(isChatAtBottom({ scrollHeight: 1000, scrollTop: 740, clientHeight: 230 }))
  assert.ok(!isChatAtBottom({ scrollHeight: 1000, scrollTop: 700, clientHeight: 230 }))
})

test('transient refresh error retains the last accessible snapshot; permission denial clears it', () => {
  const ready = { ...ingestChatMessages(createChatState('room', 'me'), [msg('visible')], 'history'), loadState: 'ready', connection: 'live' }
  const transient = failChatHistory(ready, '메시지를 불러오지 못했어요.')
  assert.equal(transient.loadState, 'ready')
  assert.strictEqual(transient.messages, ready.messages)
  assert.equal(transient.motionReady, false)
  assert.ok(transient.loadError)
  const denied = failChatHistory(transient, '확정된 참여자만 채팅을 볼 수 있어요.')
  assert.equal(denied.loadState, 'error')
  assert.equal(denied.accessDenied, true)
  assert.deepEqual(denied.messages, [])
  assert.strictEqual(ingestChatMessages(denied, [msg('stale')], 'live'), denied)
  assert.strictEqual(ingestChatMessages(denied, [msg('stale-send')], 'send'), denied)
  const restored = ingestChatMessages(denied, [msg('fresh')], 'history')
  assert.equal(restored.accessDenied, false)
  assert.deepEqual(restored.entryMessageIds, [])
})
