import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { DEMO_USER_ID } from '../src/mocks/seedData.ts'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'
import { buildMeetingLinkFromPromotion, promotionMeetingPlace, promotionToday } from '../src/features/partners/promotionMeeting.ts'

class MemoryStorage {
  #items = new Map()
  get length() { return this.#items.size }
  key(index) { return [...this.#items.keys()][index] ?? null }
  getItem(key) { return this.#items.get(key) ?? null }
  setItem(key, value) { this.#items.set(key, String(value)) }
  removeItem(key) { this.#items.delete(key) }
}

let repos
let local
const originals = new Map()
const active = 'ieum.mock.currentUserId'
beforeEach(() => {
  local = new MemoryStorage()
  for (const [name, value] of Object.entries({ localStorage: local, sessionStorage: new MemoryStorage(), window: new EventTarget() })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  }
  repos = createMockRepositories()
})

afterEach(() => {
  for (const [name, desc] of originals) {
    if (desc) Object.defineProperty(globalThis, name, desc)
    else delete globalThis[name]
  }
})

const inquiry = { category: 'SUGGESTION', title: 'QA test inquiry', content: 'Synthetic test content only.' }
const promo = () => ({
  restaurantName: '가상 식당', menuCategory: '삼겹살', region: '서울 성동구', address: '가상 도로',
  benefitType: 'DISCOUNT', benefitTitle: '가상 혜택', benefitDetail: '',
  minParticipants: 4, validUntil: promotionToday(new Date(Date.now() + 21 * 86400000)),
  usageGuide: '개인정보나 채팅방은 공개하지 않음', contactPhone: null,
})

test('mock admin simulation sees synthetic examples, not other account input', async () => {
  await repos.auth.signInDemo()
  const saved = await repos.support.create(inquiry)
  local.setItem(active, 'user-jiwoo')
  const list = await repos.support.list({ asAdmin: true })
  assert.ok(list.some((item) => item.id.startsWith('demo-sample-') && item.authorId !== 'user-jiwoo'))
  assert.ok(!list.some((item) => item.id === saved.id || item.title === inquiry.title))
  await assert.rejects(repos.support.reply(saved.id, 'ANSWERED', 'Not allowed', { asAdmin: true }))
})

test('account switch during mock mutation rejects old form instead of changing new account data', async () => {
  await repos.auth.signInDemo()
  const scope = { expectedUserId: DEMO_USER_ID }
  const attempt = repos.support.create(inquiry, scope)
  local.setItem(active, 'user-jiwoo')
  await assert.rejects(attempt, /로그인 계정이 바뀌었어요/)
  assert.ok(!(await repos.support.list()).some((item) => item.title === inquiry.title))
  local.setItem(active, DEMO_USER_ID)
  const promotion = repos.partners.create(promo(), scope)
  local.setItem(active, 'user-jiwoo')
  await assert.rejects(promotion, /로그인 계정이 바뀌었어요/)
})

function fakeDb() {
  const writes = []
  let actorId = 'u-1'
  let failure
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: actorId, email: 'test@example.invalid' } } }) },
    from(table) {
      if (table === 'profiles') return { select: () => ({ in: async () => ({ error: { message: 'Injected profile read failure' } }) }) }
      const write = async (row) => {
        if (failure) return { error: failure }
        writes.push({ table, row })
        const id = String(writes.length)
        return { data: { id, ...row, created_at: '2026-12-29', updated_at: '2026-12-29' } }
      }
      return { insert: (row) => ({ select: () => ({ single: () => write(row) }) }) }
    },
  }
  return { writes, client, setActor(id) { actorId = id }, setFailure(error) { failure = error } }
}

test('successful real-adapter writes survive nickname lookup failure without duplicate retries', async () => {
  const fake = fakeDb()
  const r = createSupabaseRepositories(fake.client)
  const a = await r.support.create(inquiry, { expectedUserId: 'u-1' })
  const b = await r.partners.create(promo(), { expectedUserId: 'u-1' })
  assert.equal(a.authorNickname, '회원')
  assert.equal(b.ownerNickname, '점주')
  assert.equal(a.id, '1')
  assert.equal(b.id,'2')
  assert.equal(fake.writes.length, 2)
  fake.setActor('u-2')
  await assert.rejects(r.support.create(inquiry, { expectedUserId: 'u-1' }), /로그인 계정이 바뀌었어요/)
  await assert.rejects(r.partners.create(promo(), { expectedUserId: 'u-1' }), /로그인 계정이 바뀌었어요/)
  assert.equal(fake.writes.length, 2)
})

test('unknown transport result warns to inspect list rather than blindly retry', async () => {
  const fake = fakeDb()
  fake.setFailure({ code: '', message: 'Failed to fetch' })
  const r = createSupabaseRepositories(fake.client)
  await assert.rejects(r.support.create(inquiry), /다시 등록하기 전에 목록/)
  await assert.rejects(r.partners.create(promo()), /다시 등록하기 전에 목록/)
})

test('promotion meeting link preserves ID, constraints and uncertainty but omits phone/private instructions', () => {
  assert.equal(promotionToday(new Date('2027-01-01T15:01:00Z')), '2027-01-02')
  const long = {
    ...promo(), id: 'test-promotion', restaurantName: '점'.repeat(60), address: '길'.repeat(120),
    region: '구'.repeat(40), contactPhone: '123456', usageGuide: 'PRIVATE_CHAT_TEXT',
  }
  const params = new URL(buildMeetingLinkFromPromotion(long), 'https://test.invalid').searchParams
  assert.equal(params.get('promotion'), long.id)
  assert.equal(params.get('validUntil'), long.validUntil)
  assert.equal(params.get('min'), '4')
  assert.ok(params.get('note').includes('보장하지 않아요'))
  assert.ok(!params.toString().includes('PRIVATE_CHAT_TEXT'))
  assert.ok(!params.toString().includes('123456'))
  assert.equal(params.get('place'), promotionMeetingPlace(long))
  assert.ok([...(`${long.region} · ${params.get('place')}`)].length <= 120)
})
