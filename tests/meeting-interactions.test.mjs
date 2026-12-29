import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_VALUES, meetingFormProgress, validateMeetingForm } from '../src/features/meetings/meetingFormModel.ts'

const now = new Date(2030, 0, 1, 12)

test('meeting form progress reflects actual validation, including optional fields', () => {
  const groups = (values, options = {}) => meetingFormProgress(validateMeetingForm(values, { now, ...options }))
  assert.deepEqual(groups(EMPTY_VALUES).map((group) => group.ready), [false, false, true])
  const introduction = { ...EMPTY_VALUES, title: '모임', menuCategory: '전골' }
  assert.deepEqual(groups(introduction).map((group) => group.ready), [true, false, true])
  const ready = { ...introduction, region: '서울특별시 성동구', regionCode:'1120000000', place: '공개 식당', date: '2030-01-02', time: '12:00' }
  assert.deepEqual(groups(ready).map((group) => group.ready), [true, true, true])
  assert.deepEqual(groups({ ...ready, date: '2030-02-30' }).map((group) => group.ready), [true, false, true])
  assert.deepEqual(groups({ ...ready, estimatedCost: '-1' }).map((group) => group.ready), [true, true, false])
  assert.deepEqual(groups(ready, { minParticipants: 5 }).map((group) => group.ready), [true, true, false])
})
