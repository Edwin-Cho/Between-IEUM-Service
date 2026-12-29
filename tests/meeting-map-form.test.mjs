import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  EMPTY_VALUES, canonicalMeetingSearch, canSetMeetingLocationPin, isSameMeetingLocationPin,
  meetingLocationPinForValues, meetingLocationText, meetingPrefillIdentity, prefillFromSearchParams,
  validateMeetingForm, valuesFromMeeting, valuesToDraft,
} from '../src/features/meetings/meetingFormModel.ts'
import { loadMeetingDraft, meetingDraftKey, saveMeetingDraft } from '../src/features/meetings/meetingDraft.ts'
import { buildMeetingLinkFromRestaurant } from '../src/features/restaurants/categoryMap.ts'
import { querySampleRestaurants, SEOUL_DISTRICTS } from '../src/features/restaurants/sampleRestaurants.ts'

let previousStorage, storage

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

const now = new Date(2030, 0, 3, 12)
const values = {
  ...EMPTY_VALUES, title: '공개 모임', menuCategory: '전골', region: '서울특별시 성동구', regionCode:'1120000000',
  place: '직접 작성한 식당', date: '2030-01-04', time: '13:30', description: '사용자 작성 소개',
}
const manualPin = { provider: 'kakao', kind: 'manual-pin', lat: 37.5427812, lng: 127.0453192 }
const placeLink = { provider: 'kakao', kind: 'place-link', placeId: '123456789' }
const snapshot = (pin = manualPin) => ({ values, prefillDetached: false, locationPin: pin })

test('live restaurant prefill is candidate ID only, even when old API fields are injected', () => {
  const params = new URLSearchParams({
    from: 'restaurant', placeId: '42', title: 'API place', menu: '전골', region: 'API region',
    place: 'API address', note: 'API response', lat: '37.5', lng: '127.1', phone: '000',
  })
  const prefill = prefillFromSearchParams(params)
  assert.equal(prefill.restaurantPlaceId, '42')
  assert.deepEqual(prefill.values, EMPTY_VALUES)
  assert.equal(canonicalMeetingSearch(params, prefill), '?from=restaurant&placeId=42')
  assert.ok(!meetingPrefillIdentity(prefill).includes('API'))
  assert.equal(prefill.values.locationPin, undefined)
  assert.equal(valuesToDraft(values).locationPin, null)
  const old = new URLSearchParams('from=restaurant&title=old&place=API+address&lat=37.5')
  assert.equal(prefillFromSearchParams(old), null)
  assert.equal(canonicalMeetingSearch(old, null), '')
  const invalid = new URLSearchParams('from=restaurant&placeId=javascript%3Aalert%281%29&place=API+address')
  assert.equal(prefillFromSearchParams(invalid), null)
  assert.equal(canonicalMeetingSearch(invalid, null), '')
  const edit = new URLSearchParams('edit=abc&from=restaurant&title=API+name')
  assert.equal(canonicalMeetingSearch(edit, null), '?edit=abc')
})

test('known synthetic sample uses only independent fixture text and never a map pin', () => {
  const district = SEOUL_DISTRICTS[0]
  const sample = querySampleRestaurants({ centerLat: district.lat, centerLng: district.lng })[0]
  const params = new URLSearchParams(buildMeetingLinkFromRestaurant(sample, 'sample').split('?')[1])
  params.set('place', 'Forged API address')
  params.set('title', 'Forged title')
  params.set('lat', '37.5')
  const prefill = prefillFromSearchParams(params, { allowSample: true })
  assert.ok(prefill.values.place.includes(sample.name))
  assert.ok(!prefill.values.place.includes('Forged'))
  assert.match(prefill.values.description, /샘플/)
  assert.equal(prefill.restaurantPlaceId, undefined)
  assert.equal(prefill.values.locationPin, undefined)
  assert.equal(canonicalMeetingSearch(params, prefill), `?from=restaurant&sampleId=${sample.id}`)
  assert.equal(prefillFromSearchParams(new URLSearchParams('from=restaurant&sampleId=unknown&place=forged'), { allowSample: true }), null)
  assert.equal(prefillFromSearchParams(params, { allowSample: false }), null)
  assert.equal(prefillFromSearchParams(params), null)
  assert.equal(canonicalMeetingSearch(params, prefillFromSearchParams(params, { allowSample: false })), '')
})

test('manual coordinate or ID link has exact independent payload and legacy text round-trips', () => {
  assert.deepEqual(validateMeetingForm(values, { now, locationPin: manualPin }), {})
  const draft = valuesToDraft(values, manualPin)
  assert.deepEqual(draft.locationPin, manualPin)
  assert.equal(draft.location, '서울특별시 성동구 · 직접 작성한 식당')
  assert.equal(draft.regionCode, '1120000000')
  assert.deepEqual(valuesFromMeeting(draft), values)
  assert.deepEqual(meetingLocationPinForValues(valuesFromMeeting(draft), draft.locationPin), manualPin)
  assert.deepEqual(valuesToDraft(values, placeLink).locationPin, placeLink)
  assert.equal(valuesToDraft(values).locationPin, null)
  assert.ok(isSameMeetingLocationPin(manualPin, { ...manualPin }))
  assert.ok(!isSameMeetingLocationPin(manualPin, { ...manualPin, lng: manualPin.lng + 0.0000001 }))
  assert.ok(!isSameMeetingLocationPin(manualPin, placeLink))
  assert.ok(isSameMeetingLocationPin(placeLink, { ...placeLink }))
})

test('a valid location pin requires independently authored, bounded location text', () => {
  for (const invalid of [
    { ...values, region: '' },
    { ...values, region: '서울 · 성동구' },
    { ...values, region: '가'.repeat(40), place: '나'.repeat(78) },
  ]) {
    assert.equal(canSetMeetingLocationPin(invalid), false)
    assert.equal(meetingLocationPinForValues(invalid, manualPin), null)
  }
  assert.equal(canSetMeetingLocationPin(values), true)
  assert.ok(validateMeetingForm(values, { now, locationPin: { ...placeLink, lat: 37 } }).place)
  assert.equal(valuesToDraft(values, { ...manualPin, name: 'API result' }).locationPin, null)
  assert.equal(valuesToDraft(values, { ...placeLink, address: 'API result' }).locationPin, null)
})

test('scoped drafts restore exact independent location pin and preserve explicit detachment', () => {
  const key = meetingDraftKey('account-a')
  assert.equal(saveMeetingDraft(key, 'account-a', snapshot()), true)
  const raw = JSON.parse(storage.getItem(key))
  assert.equal(raw.pinLocation, meetingLocationText(values))
  assert.deepEqual(raw.locationPin, manualPin)
  assert.deepEqual(loadMeetingDraft(key, 'account-a', EMPTY_VALUES), snapshot())
  assert.equal(loadMeetingDraft(key, 'account-b', EMPTY_VALUES), null)
  assert.deepEqual(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).locationPin, manualPin)
  const prefill = prefillFromSearchParams(new URLSearchParams('from=restaurant&placeId=123456789'))
  const linkKey = meetingDraftKey('account-a', undefined, prefill)
  assert.equal(loadMeetingDraft(linkKey, 'account-a', EMPTY_VALUES), null)
  saveMeetingDraft(linkKey, 'account-a', snapshot(placeLink))
  assert.deepEqual(loadMeetingDraft(linkKey, 'account-a', EMPTY_VALUES).locationPin, placeLink)
  saveMeetingDraft(linkKey, 'account-a', snapshot(null))
  assert.equal(loadMeetingDraft(linkKey, 'account-a', EMPTY_VALUES).locationPin, null)
  assert.deepEqual(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).locationPin, manualPin)
})

test('corrupt or stale draft pin fails closed while text survives', () => {
  const key = meetingDraftKey('account-a')
  const good = { userId: 'account-a', ...snapshot(), pinLocation: meetingLocationText(values) }
  storage.setItem(key, JSON.stringify({ ...good, values: { ...values, place: 'Changed place' } }))
  assert.equal(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).locationPin, null)
  assert.equal(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).values.place, 'Changed place')
  storage.setItem(key, JSON.stringify({ ...good, locationPin: { ...manualPin, lat: 200 } }))
  assert.equal(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).locationPin, null)
  storage.setItem(key, JSON.stringify({ ...good, locationPin: { ...placeLink, name: 'API result' } }))
  assert.equal(loadMeetingDraft(key, 'account-a', EMPTY_VALUES).locationPin, null)
  const old = { userId: 'account-a', values, prefillDetached: false }
  storage.setItem(key, JSON.stringify(old))
  const restored = loadMeetingDraft(key, 'account-a', EMPTY_VALUES)
  assert.equal(restored.locationPin, undefined)
  assert.deepEqual(restored.values, values)
})

test('incomplete pin-first drafts restore manual coordinates, but cannot be submitted without a region',()=>{
  const key = meetingDraftKey('pin-first')
  assert.equal(saveMeetingDraft(key,'pin-first',{values:EMPTY_VALUES,locationPin:manualPin,prefillDetached:false}),true)
  assert.deepEqual(loadMeetingDraft(key,'pin-first',EMPTY_VALUES).locationPin,manualPin)
  assert.ok(validateMeetingForm(EMPTY_VALUES,{now,locationPin:manualPin}).region)
  assert.throws(()=>valuesToDraft(EMPTY_VALUES,manualPin),/공식 지역/)
})
