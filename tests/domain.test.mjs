import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatActivation, funnelSteps, formatRate, matchSuccess, openSeatMeetings } from '../src/features/analytics/metrics.ts'
import { getSafeRedirect } from '../src/features/auth/safeRedirect.ts'
import { sortMeetings } from '../src/features/discovery/sort.ts'
import { EMPTY_VALUES, validateMeetingForm, valuesFromMeeting, valuesToDraft } from '../src/features/meetings/meetingFormModel.ts'
import { MENU_CATEGORIES } from '../src/types/domain.ts'

test('activation and conversion distinguish zero from no denominator', () => {
  assert.equal(formatRate(matchSuccess({ totalMeetings: 0 }).rate), '—')
  assert.deepEqual(chatActivation({ confirmedMatches: 0 }), { confirmed: 0, chatted: 0, rate: 0 })
  assert.equal(formatRate(chatActivation({ confirmedMatches: 3, chattedConfirmedMatches: 1 }).rate), '33.3%')
})

test('funnel conversion uses overlapping distinct sessions, not raw event counts', () => {
  const summary = {
    eventCounts: { page_view: 300, filter_applied: 200 },
    funnelSessions: [
      ['page_view', 10, 10], ['filter_applied', 8, 4], ['meeting_viewed', 4, 1],
      ['join_requested', 0, 0], ['chat_message_sent', 0, 0],
    ].map(([event, sessions, fromPrevious]) => ({ event, sessions, fromPrevious })),
  }
  const steps = funnelSteps(summary)
  assert.equal(steps[1].count, 200)
  assert.equal(steps[1].rateFromPrevious, 40)
  assert.equal(steps[1].widthPercent, 80)
  assert.equal(steps[4].rateFromPrevious, null)
  assert.equal(funnelSteps({ ...summary, funnelSessions: [] })[1].rateFromPrevious, null)
})

const now = new Date(2030, 0, 3, 12, 0)
const valid = {
  ...EMPTY_VALUES, title: '  Lunch  ', region: '서울특별시 강남구', regionCode: '1168000000', place: 'Cafe', menuCategory: MENU_CATEGORIES[0],
  date: '2030-01-04', time: '13:30', maxParticipants: '4', estimatedCost: '', description: 'Together',
}

test('form validates a local date/time and round-trips an optional estimated cost', () => {
  assert.deepEqual(validateMeetingForm(valid, { now }), {})
  const draft = valuesToDraft(valid)
  assert.equal(draft.title, 'Lunch')
  assert.equal(draft.estimatedCost, null)
  assert.equal(new Date(draft.meetAt).getHours(), 13)
  assert.deepEqual(valuesFromMeeting(draft), { ...valid, title: 'Lunch' })
})

test('form rejects a normalized impossible day and a meeting at the current minute', () => {
  assert.ok(validateMeetingForm({ ...valid, date: '2030-02-30' }, { now }).date)
  assert.ok(validateMeetingForm({ ...valid, date: '2030-01-03', time: '12:00' }, { now }).time)
})

test('form enforces host-inclusive capacity and nonnegative integer costs', () => {
  assert.ok(validateMeetingForm({ ...valid, maxParticipants: '3' }, { now, minParticipants: 4 }).maxParticipants)
  assert.ok(validateMeetingForm({ ...valid, estimatedCost: '-1' }, { now }).estimatedCost)
  assert.ok(validateMeetingForm({ ...valid, estimatedCost: '0.5' }, { now }).estimatedCost)
  assert.deepEqual(validateMeetingForm({ ...valid, estimatedCost: '0' }, { now, minParticipants: 4 }), {})
})

test('feed sort does not mutate; available seats exclude the host', () => {
  const make = (id, status, offset) => ({ id, status, meetAt: new Date(now.getTime() + offset).toISOString(), maxParticipants: 4, confirmedCount: 1 })
  const items = [make('closed', 'CLOSED', 20), make('full', 'FULL', 10), make('near', 'OPEN', 1),
    make('past', 'OPEN', -10), make('late', 'OPEN', 10)]
  assert.deepEqual(sortMeetings(items, now).map(x => x.id), ['near', 'late', 'full', 'past', 'closed'])
  assert.equal(items[0].id, 'closed')
  assert.deepEqual(openSeatMeetings(items, now.getTime()).map(x => [x.meeting.id, x.remaining]), [['near', 2], ['late', 2]])
})

test('login return accepts internal routes and rejects external or malformed destinations', (t) => {
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin: 'https://ieum.example' } } })
  t.after(() => { delete globalThis.window })
  assert.equal(getSafeRedirect('/matches?tab=chat#latest'), '/matches?tab=chat#latest')
  for (const target of [null, '', '//example.org', 'https://example.org', '/\\example.org', '/a\nb']) {
    assert.equal(getSafeRedirect(target), null)
  }
})
