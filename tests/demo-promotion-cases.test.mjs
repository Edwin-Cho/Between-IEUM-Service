import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDemoPromotionCases, filterDemoPromotionCases, DEMO_PROMOTION_CASE_COUNT } from '../src/mocks/demoPromotionCases.ts'
import { MENU_CATEGORIES, PROMOTION_BENEFIT_TYPES } from '../src/types/domain.ts'
import { MENU_CATALOG } from '../src/features/recommend/menuCatalog.ts'
import { menuSetPhotoUrl } from '../src/features/recommend/menuSetPhotos.ts'
import { promotionToday } from '../src/features/partners/promotionMeeting.ts'
import { findRegionByCode } from '../src/features/regions/regionCatalog.ts'

const now = new Date('2026-12-31T14:59:50Z')
const rows = createDemoPromotionCases(now)
const unique = (key, items = rows) => new Set(items.map(r => r[key]))

test('48 distinct fictional promotions cover every menu and benefit type with plausible conditions and 24 official neighborhoods', () => {
  assert.equal(DEMO_PROMOTION_CASE_COUNT, 48)
  assert.equal(rows.length, 48)
  assert.equal(unique('id').size, 48)
  assert.equal(unique('restaurantName').size, 48)
  assert.equal(unique('regionCode').size, 24)
  assert.deepEqual(unique('menuCategory'), new Set(MENU_CATEGORIES))
  assert.deepEqual(unique('benefitType'), new Set(PROMOTION_BENEFIT_TYPES))
  assert.deepEqual(rows, createDemoPromotionCases(new Date('2026-12-31T00:00:01Z')))
  for (const row of rows) {
    assert.match(row.id, /^demo-promotion-\d{3}$/)
    assert.match(row.restaurantName, /^가상 매장 /)
    assert.match(row.benefitDetail, /가상/)
    assert.equal(findRegionByCode(row.regionCode)?.name, row.region)
    assert.ok(row.validUntil > promotionToday(now))
    assert.ok(row.minParticipants >= 2 && row.minParticipants <= 10)
    for (const key of ['ownerId', 'ownerNickname', 'contactPhone', 'address', 'status', 'usageGuide', 'locationPin'])
      assert.equal(Object.hasOwn(row, key), false)
  }
  for (const category of MENU_CATEGORIES) for (const type of PROMOTION_BENEFIT_TYPES)
    assert.equal(rows.filter(r => r.menuCategory === category && r.benefitType === type).length, 2)
  const after = createDemoPromotionCases(new Date('2026-12-31T15:00:10Z'))
  assert.deepEqual(after.map(r => r.id), rows.map(r => r.id))
  assert.notEqual(after[0].validUntil, rows[0].validUntil)
})

test('16 bundled menu set photos are exact matches, no external resources', () => {
  assert.equal(unique('menuPhotoUrl').size, 16)
  for (const row of rows) {
    const menu = MENU_CATALOG.find(c => c.dishName === row.menuName)
    assert.equal(row.menuCategory, menu.category)
    assert.equal(row.menuPhotoUrl, menuSetPhotoUrl(menu.id))
    assert.match(row.menuPhotoUrl, /^\/demo-media\/menu-sets\/[a-z0-9-]+\.webp$/)
    const bytes = readFileSync(new URL('../public' + row.menuPhotoUrl, import.meta.url))
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF')
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
  }
})

test('combined region/store name/menu/benefit filters and expiry are read-only', () => {
  const first = rows[0]
  const selected = filterDemoPromotionCases(rows, {
    region: '서울 강남구 역삼동', menuCategory: first.menuCategory, benefitType: first.benefitType,
  }, now)
  assert.deepEqual(selected.map(r => r.id), [first.id])
  assert.deepEqual(filterDemoPromotionCases(rows, { region: '가상매장 001' }, now).map(r => r.id), [first.id])
  assert.deepEqual(filterDemoPromotionCases(rows, { region: '정자동' }, now).length, 4)
  assert.deepEqual(filterDemoPromotionCases(rows, { region: '찾을수없는가상지역' }, now), [])
  assert.equal(filterDemoPromotionCases(rows, { activeOnly: true }, now).length, 48)
  assert.equal(filterDemoPromotionCases(rows, { activeOnly: false }, now).length, 48)
  assert.equal(filterDemoPromotionCases(rows, {}, new Date('2027-03-01T00:00:00Z')).length, 0)
  assert.equal(rows.length, 48)
})

test('example cards have no mutation, repository, navigation, clipboard or real-contact hooks', () => {
  const source = readFileSync(new URL('../src/features/partners/DemoPromotionGallery.tsx', import.meta.url), 'utf8')
  assert.match(source, /PAGE_SIZE = 12/)
  assert.match(source, /실제 사용·예약 불가/)
  assert.match(source, /가상 혜택/)
  for (const forbidden of ['repositories', 'buildMeetingLinkFromPromotion', 'ButtonLink', 'navigator.clipboard', 'href=', 'tel:'])
    assert.equal(source.includes(forbidden), false, forbidden)
})