import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_VALUES,
  descriptionWithPromotion,
  meetingPrefillIdentity,
  prefillFromSearchParams,
  promotionMeetingIssue,
  validateMeetingForm,
} from '../src/features/meetings/meetingFormModel.ts'
import {
  legacyMeetingDraftKey,
  loadMeetingDraft,
  meetingDraftKey,
  removeMeetingDraft,
  saveMeetingDraft,
} from '../src/features/meetings/meetingDraft.ts'
import {
  buildMeetingLinkFromPromotion,
  formatPromotionMeetingNote,
  promotionMeetingPlace,
} from '../src/features/partners/promotionMeeting.ts'

let storage, previousStorage

beforeEach(() => {
  const items = new Map()
  storage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
    removeItem: (key) => items.delete(key),
  }
  previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true })
})

afterEach(() => {
  if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage)
  else delete globalThis.sessionStorage
})

const query = (source, title) => prefillFromSearchParams(new URLSearchParams(
  source === 'restaurant' ? { from: source, placeId: title === 'Same' ? '101' : '202' } : { from: source, title },
))
const snapshot = (title, prefillDetached = false) => ({
  values: { ...EMPTY_VALUES, title }, prefillDetached,
})
const promo = {
  id: 'promotion-1', status: 'ACTIVE', restaurantName: '식당', region: '서울 성수',
  address: '서울 성동구 1', menuCategory: '삼겹살', benefitTitle: '음료 할인',
  minParticipants: 4, validUntil: '2027-06-30',
}

test('account and source-specific drafts survive other source opens and removals', () => {
  const ordinary = meetingDraftKey('a')
  const restaurant = meetingDraftKey('a', undefined, query('restaurant', 'Same'))
  const recommend = meetingDraftKey('a', undefined, query('recommend', 'Same'))
  const other = meetingDraftKey('b')
  const otherRestaurant = meetingDraftKey('a', undefined, query('restaurant', 'Different'))
  assert.equal(new Set([ordinary, restaurant, recommend, other, otherRestaurant]).size, 5)
  saveMeetingDraft(ordinary, 'a', snapshot('ordinary note'))
  saveMeetingDraft(restaurant, 'a', snapshot('restaurant note'))
  saveMeetingDraft(recommend, 'a', snapshot('recommend note'))
  saveMeetingDraft(other, 'b', snapshot('private note'))

  removeMeetingDraft(otherRestaurant, 'a')
  assert.deepEqual(loadMeetingDraft(ordinary, 'a', EMPTY_VALUES), snapshot('ordinary note'))
  assert.deepEqual(loadMeetingDraft(restaurant, 'a', EMPTY_VALUES), snapshot('restaurant note'))
  assert.deepEqual(loadMeetingDraft(recommend, 'a', EMPTY_VALUES), snapshot('recommend note'))
  assert.equal(loadMeetingDraft(other, 'a', EMPTY_VALUES), null)
  removeMeetingDraft(restaurant, 'b')
  assert.deepEqual(loadMeetingDraft(restaurant, 'a', EMPTY_VALUES), snapshot('restaurant note'))
  removeMeetingDraft(restaurant, 'a')
  assert.equal(loadMeetingDraft(restaurant, 'a', EMPTY_VALUES), null)
  assert.deepEqual(loadMeetingDraft(ordinary, 'a', EMPTY_VALUES), snapshot('ordinary note'))
})

test('legacy ordinary draft is moved only by the owner and never by a prefill', () => {
  const legacy = legacyMeetingDraftKey()
  storage.setItem(legacy, JSON.stringify({ userId: 'a', ...snapshot('legacy') }))
  const ordinary = meetingDraftKey('a')
  const prefill = meetingDraftKey('a', undefined, query('restaurant', 'prefill'))
  assert.equal(loadMeetingDraft(prefill, 'a', EMPTY_VALUES), null)
  removeMeetingDraft(meetingDraftKey('b'), 'b', legacy)
  assert.ok(storage.getItem(legacy))
  const restored = loadMeetingDraft(ordinary, 'a', EMPTY_VALUES, legacy)
  assert.deepEqual(restored, snapshot('legacy'))
  saveMeetingDraft(ordinary, 'a', restored, legacy)
  assert.equal(storage.getItem(legacy), null)
  assert.deepEqual(loadMeetingDraft(ordinary, 'a', EMPTY_VALUES), restored)
})

test('prefill draft identity normalizes query order and partner scope uses stable ID', () => {
  const a = prefillFromSearchParams(new URLSearchParams('from=recommend&title=One&region=서울'))
  const b = prefillFromSearchParams(new URLSearchParams('region=서울&title=One&from=recommend'))
  assert.equal(meetingPrefillIdentity(a), meetingPrefillIdentity(b))
  const p1 = prefillFromSearchParams(new URLSearchParams('from=partner&promotion=p-1&title=Old'))
  const p2 = prefillFromSearchParams(new URLSearchParams('from=partner&promotion=p-1&title=New'))
  assert.equal(meetingPrefillIdentity(p1), meetingPrefillIdentity(p2))
  const key = meetingDraftKey('a', undefined, p1)
  saveMeetingDraft(key, 'a', snapshot('edited', true))
  assert.deepEqual(loadMeetingDraft(key, 'a', p2.values), snapshot('edited', true))
})

test('partner query carries an ID only; stale or foreign note and title are not copied', () => {
  const params = new URLSearchParams(buildMeetingLinkFromPromotion(promo).split('?')[1])
  params.set('title', 'Guaranteed benefit')
  params.set('note', 'Guaranteed benefit')
  params.set('min', '2')
  params.set('validUntil', '2099-01-01')
  const prefill = prefillFromSearchParams(params)
  assert.equal(prefill.promotionId, promo.id)
  assert.equal(prefill.values.description, '')
  assert.ok(!prefill.values.title.includes('Guaranteed benefit'))
  assert.equal(prefill.values.maxParticipants, '2')
  const expectedPlace = promotionMeetingPlace(promo)
  assert.ok(promotionMeetingIssue(prefill.values, promo, '2027-01-01', expectedPlace))
  const valid = { ...prefill.values, maxParticipants: '4', date: '2027-05-01', time: '12:00' }
  assert.equal(promotionMeetingIssue(valid, promo, '2027-01-01', expectedPlace), null)
  assert.ok(promotionMeetingIssue({ ...valid, date: '2027-07-02' }, promo, '2027-01-01', expectedPlace))
  assert.ok(promotionMeetingIssue({ ...valid, place: 'Other restaurant' }, promo, '2027-01-01', expectedPlace))
  assert.ok(promotionMeetingIssue(valid, { ...promo, status: 'CLOSED' }, '2027-01-01', expectedPlace))
  assert.ok(promotionMeetingIssue(valid, null, '2027-01-01', expectedPlace))
  assert.ok(promotionMeetingIssue(valid, promo, '2027-07-02', expectedPlace))
  const notice = formatPromotionMeetingNote(promo)
  assert.match(notice, /IEUM은 혜택을 보장하지/)
  assert.match(notice, /최소 4명/)
  assert.ok(descriptionWithPromotion('사용자 작성', notice).endsWith('사용자 작성'))
})

test('combined location maximum matches backend storage limit', () => {
  const values = { ...EMPTY_VALUES, region: '가'.repeat(40), place: '나'.repeat(78) }
  assert.ok(validateMeetingForm(values).place)
  assert.equal(validateMeetingForm({ ...values, place: '나'.repeat(77) }).place, undefined)
  const long = { ...promo, restaurantName: '가'.repeat(60), address: '나'.repeat(120) }
  const place = promotionMeetingPlace(long)
  assert.equal(place, long.restaurantName)
})
