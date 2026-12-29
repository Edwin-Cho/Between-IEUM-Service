import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { prefillFromSearchParams } from '../src/features/meetings/meetingFormModel.ts'
import { filterMenuCandidates, pickNextMenu } from '../src/features/recommend/menuCatalog.ts'
import {
  buildMeetingLinkFromRestaurant,
  extractRegionFromAddress,
  formatDistance,
  mapKakaoCategory,
} from '../src/features/restaurants/categoryMap.ts'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { DEMO_USER_ID } from '../src/mocks/seedData.ts'

class MemoryStorage {
  #items = new Map()
  get length() { return this.#items.size }
  key(index) { return [...this.#items.keys()][index] ?? null }
  getItem(key) { return this.#items.get(key) ?? null }
  setItem(key, value) { this.#items.set(key, String(value)) }
  removeItem(key) { this.#items.delete(key) }
}

const activeUserKey = 'ieum.mock.currentUserId'
let local
let repos
const originals = new Map()

beforeEach(() => {
  local = new MemoryStorage()
  for (const [name, value] of Object.entries({
    localStorage: local,
    sessionStorage: new MemoryStorage(),
    window: new EventTarget(),
  })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  }
  repos = createMockRepositories()
})

afterEach(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  }
})

test('restaurant category mapping, distance formatting, and ID-only link round-trip', () => {
  assert.equal(mapKakaoCategory('음식점 > 한식 > 육류,고기 > 삼겹살'), '삼겹살')
  assert.equal(mapKakaoCategory('음식점 > 한식 > 닭요리 > 닭갈비'), '닭갈비')
  assert.equal(mapKakaoCategory('음식점 > 일식 > 초밥,롤'), '일식')
  assert.equal(mapKakaoCategory('음식점 > 중식 > 마라샹궈'), '중식')
  assert.equal(mapKakaoCategory('음식점 > 아시아음식 > 인도음식'), '기타')
  assert.equal(extractRegionFromAddress('서울 성동구 연무장길 41'), '서울 성동구')
  assert.equal(formatDistance(420), '420m')
  assert.equal(formatDistance(1450), '1.5km')

  const link = buildMeetingLinkFromRestaurant({
    id: '123456',
    name: '성수 연무장 돼지집',
    category: '삼겹살',
    rawCategory: '삼겹살',
    roadAddress: '서울 성동구 연무장길 41',
    region: '서울 · 성동구',
    phone: '02-462-1180',
    distanceMeters: 300,
    lat: 37.54,
    lng: 127.05,
    placeUrl: 'https://map.kakao.com/link/search/test',
  })
  const query = new URLSearchParams(link.split('?')[1])
  const prefill = prefillFromSearchParams(query)
  assert.ok(prefill)
  assert.equal(prefill.source, 'restaurant')
  assert.deepEqual([...query.entries()], [['from', 'restaurant'], ['placeId', '123456']])
  assert.equal(prefill.restaurantPlaceId, '123456')
  assert.equal(prefill.values.menuCategory, '')
  assert.equal(prefill.values.region, '')
  assert.equal(prefill.values.place, '')
  assert.equal(prefill.values.description, '')
})

test('menu recommender honors excluded categories and avoids consecutive repeats', () => {
  const pool = filterMenuCandidates({
    mealTime: 'DINNER',
    partySize: '3-4',
    budget: 'AROUND_20K',
    excludedCategories: ['삼겹살', '닭갈비'],
  })
  assert.ok(pool.candidates.length >= 2)
  assert.ok(pool.candidates.every((item) => item.category !== '삼겹살' && item.category !== '닭갈비'))

  const first = pickNextMenu(pool.candidates, [], () => 0)
  const second = pickNextMenu(pool.candidates, [first.id], () => 0)
  assert.ok(first && second)
  assert.notEqual(first.id, second.id)
})

test('support inquiries enforce author/admin privacy and reply rules', async () => {
  await assert.rejects(repos.support.list())
  await repos.auth.signInDemo()

  const ownOnly = await repos.support.list()
  assert.ok(ownOnly.length >= 1)
  assert.ok(ownOnly.every((item) => item.authorId === DEMO_USER_ID))

  const created = await repos.support.create({
    category: 'SUGGESTION',
    title: '테스트 건의사항',
    content: '이음 서비스에 새로운 추천 기능이 잘 작동하는지 확인합니다.',
  })
  assert.equal(created.status, 'RECEIVED')
  assert.equal(created.authorId, DEMO_USER_ID)

  // 일반 사용자는 관리자 답변 불가
  await assert.rejects(repos.support.reply(created.id, 'ANSWERED', '임의 답변'))

  // 관리자 시연 모드에서는 타인 글 조회 및 답변 가능
  const allInquiries = await repos.support.list({ asAdmin: true })
  assert.ok(allInquiries.some((item) => item.authorId !== DEMO_USER_ID))

  const replied = await repos.support.reply(created.id, 'ANSWERED', '확인 후 반영했습니다.', { asAdmin: true })
  assert.equal(replied.status, 'ANSWERED')
  assert.equal(replied.adminReply, '확인 후 반영했습니다.')

  // 답변 완료된 문의는 작성자라도 수정 불가
  await assert.rejects(
    repos.support.update(created.id, {
      category: 'SUGGESTION',
      title: '수정 시도',
      content: '답변 완료 후에는 수정할 수 없어야 합니다.',
    }),
  )
})

test('partner promotions auto-close expired items and enforce owner permissions', async () => {
  const all = await repos.partners.list()
  const activeOnly = await repos.partners.list({ activeOnly: true })
  assert.ok(all.every((item) => item.status === 'ACTIVE'))
  assert.ok(activeOnly.every((item) => item.status === 'ACTIVE'))
  assert.equal(all.length, activeOnly.length)

  // 만료 혜택은 익명·타 회원에게 보이지 않고 소유자/관리자만 이력을 확인합니다.
  local.setItem(activeUserKey, 'user-seoyeon')
  assert.ok((await repos.partners.list()).some((item) => item.id === 'promo-6' && item.status === 'CLOSED'))
  assert.ok(!(await repos.partners.list({ activeOnly: true })).some((item) => item.id === 'promo-6'))
  local.setItem(activeUserKey, 'user-jiwoo')
  assert.ok(!(await repos.partners.list()).some((item) => item.id === 'promo-6'))
  const db = JSON.parse(local.getItem('ieum.mock.db.v1'))
  db.profiles.find((p) => p.id === 'user-jiwoo').role = 'ADMIN'
  local.setItem('ieum.mock.db.v1', JSON.stringify(db))
  assert.ok((await repos.partners.list()).some((item) => item.id === 'promo-6' && item.status === 'CLOSED'))
  db.profiles.find((p) => p.id === 'user-jiwoo').role = 'USER'
  local.setItem('ieum.mock.db.v1', JSON.stringify(db))

  await repos.auth.signInDemo()
  const nextMonth = new Date()
  nextMonth.setDate(nextMonth.getDate() + 20)
  const validUntil = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}-${String(nextMonth.getDate()).padStart(2, '0')}`

  const created = await repos.partners.create({
    restaurantName: '성수 테스트 식당',
    menuCategory: '삼겹살',
    region: '서울 성수',
    address: '서울 성동구 연무장길 99',
    benefitType: 'DISCOUNT',
    benefitTitle: '4인 이상 10% 할인',
    benefitDetail: '평일 저녁 적용',
    minParticipants: 4,
    validUntil,
    usageGuide: '결제 시 IEUM 화면 제시',
    contactPhone: '02-1234-5678',
  })
  assert.equal(created.status, 'ACTIVE')

  // 타 계정은 수정/마감 불가
  local.setItem(activeUserKey, 'user-jiwoo')
  await assert.rejects(repos.partners.setStatus(created.id, 'CLOSED'))

  // 등록자 본인은 마감 가능
  local.setItem(activeUserKey, DEMO_USER_ID)
  const closed = await repos.partners.setStatus(created.id, 'CLOSED')
  assert.equal(closed.status, 'CLOSED')
  assert.ok((await repos.partners.list()).some((item) => item.id === created.id && item.status === 'CLOSED'))
  await repos.auth.signOut()
  assert.ok(!(await repos.partners.list()).some((item) => item.id === created.id))
})
