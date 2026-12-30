import { test, expect } from '@playwright/test'
import { fixtureSdk } from './kakao-sdk-fixture.mjs'

async function controlledPlaces(page) {
  await page.route(/https?:\/\/[^/]*kakao(?:cdn)?\.net\/|https?:\/\/[^/]*kakao\.com\//, route => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'dapi.kakao.com' || url.pathname !== '/v2/maps/sdk.js') return route.abort('blockedbyclient')
    return route.fulfill({ contentType: 'text/javascript', body: fixtureSdk() + `
      window.qaQueries=[]; window.qaAddresses=[]; window.qaPending=[]; window.qaPlaceCalls=[];
      const coords = {'서울특별시 강남구':['1168000000','37.498','127.0276'],
        '부산광역시 해운대구 우동':['2635010500','35.162','129.157']};
      window.kakao.maps.services.Geocoder=class { addressSearch(q,cb) {
        window.qaAddresses.push(q); const area=coords[q];
        queueMicrotask(()=>cb(area?[{address_type:'REGION',address_name:q,address:{b_code:area[0]},y:area[1],x:area[2]}]:[],area?'OK':'ZERO_RESULT'));
      }};
      window.kakao.maps.services.Places=class { categorySearch(q,cb,opts) {
        const lat=opts.location.getLat(), lng=opts.location.getLng(), name=lat<36?'부산 검증 식당':'서울 검증 식당';
        window.qaPlaceCalls.push([lat,lng]); queueMicrotask(()=>cb(Array.from({length:12},(_,i)=>({
          id:String(i+100),place_name:name+i,category_name:'음식점 > 한식',road_address_name:'검증용 주소',
          x:String(lng),y:String(lat),place_url:'',phone:''})), 'OK'));
      } keywordSearch(q,cb) { window.qaQueries.push(q); window.qaPending.push(()=>cb([], 'ZERO_RESULT')); }};
    ` })
  })
}

for (const width of [390, 1440]) test(`filter refresh keeps scrolled viewport and its inert previous cards (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 })
  await controlledPlaces(page)
  await page.goto('/restaurants')
  await page.getByRole('combobox', {name:'검색 권역'}).fill('강남구')
  await page.getByRole('option', {name:'서울특별시 강남구',exact:true}).click()
  const list = page.locator('ul').filter({ has: page.locator('[id="restaurant-card-100"]') })
  await expect(list.locator(':scope > li')).toHaveCount(10)
  const chip = page.getByRole('button', { name: '삼겹살', exact: true })
  await chip.scrollIntoViewIfNeeded()
  // A customer has scrolled the filter rail into view, then presses a visible control.
  await chip.evaluate(el => window.scrollTo({ top: scrollY + el.getBoundingClientRect().top - 130, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(40)
  const before = await page.evaluate(() => ({ y: scrollY, height: document.documentElement.scrollHeight }))
  await chip.click()
  await expect(page.getByText(/갱신 중 · 아래는 이전 결과/)).toBeVisible()
  await expect(list).toHaveAttribute('inert', '')
  await expect(list).toHaveAttribute('aria-busy', 'true')
  await expect(list.locator(':scope > li')).toHaveCount(10)
  await expect(page.getByRole('link', { name: '이 식당으로 모임 만들기' })).toHaveCount(0)
  const during = await page.evaluate(() => ({ y: scrollY, height: document.documentElement.scrollHeight }))
  expect(Math.abs(during.y-before.y)).toBeLessThanOrEqual(2)
  expect(during.height).toBeGreaterThanOrEqual(before.height-2)
  await page.evaluate(() => window.qaPending.at(-1)())
  await expect(page.getByText('조건에 맞는 식당을 찾지 못했어요')).toBeVisible()
  expect(Math.abs(await page.evaluate(() => scrollY)-before.y)).toBeLessThanOrEqual(2)
  await expect(list).toHaveCount(0)
})

test('nationwide neighborhood selects a fresh transient center and never silently searches the previous region', async ({ page }) => {
  await controlledPlaces(page)
  await page.goto('/restaurants')
  await page.getByRole('combobox', {name:'검색 권역'}).fill('강남구')
  await page.getByRole('option', {name:'서울특별시 강남구',exact:true}).click()
  await expect(page.getByRole('heading',{name:'서울 검증 식당0',exact:true})).toBeVisible()
  const field=page.getByRole('combobox',{name:'검색 권역'})
  await field.fill('해운대구 우동')
  await page.getByRole('option',{name:'부산광역시 해운대구 우동',exact:true}).click()
  await expect(page.getByRole('heading',{name:'부산 검증 식당0',exact:true})).toBeVisible()
  expect(await page.evaluate(()=>window.qaPlaceCalls.at(-1))).toEqual([35.162,129.157])
  expect(await page.evaluate(()=>window.qaAddresses.at(-1))).toBe('부산광역시 해운대구 우동')
  expect(await page.evaluate(()=>JSON.stringify(localStorage))).not.toMatch(/129\.157|부산 검증 식당/)
  const count=await page.evaluate(()=>window.qaPlaceCalls.length)
  await field.fill('해운대구 좌동')
  await page.getByRole('option',{name:'부산광역시 해운대구 좌동',exact:true}).click()
  await expect(page.getByText('선택한 지역 중심을 확인할 수 없어요')).toBeVisible()
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(0)
  expect(await page.evaluate(()=>window.qaPlaceCalls.length)).toBe(count)
})

test('a superseded category response cannot replace the latest restaurant search', async ({ page }) => {
  await controlledPlaces(page)
  await page.goto('/restaurants')
  await page.getByRole('combobox', {name:'검색 권역'}).fill('강남구')
  await page.getByRole('option', {name:'서울특별시 강남구',exact:true}).click()
  await expect(page.getByRole('heading',{name:'서울 검증 식당0',exact:true})).toBeVisible()
  const rail=page.getByRole('group',{name:'메뉴 카테고리 필터'})
  await rail.getByRole('button',{name:'삼겹살',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>window.qaPending.length)).toBe(1)
  await rail.getByRole('combobox',{name:'전체 메뉴'}).click()
  await page.getByRole('option',{name:'중식',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>window.qaPending.length)).toBe(2)
  await page.evaluate(()=>window.qaPending[0]())
  await expect(page.getByText(/갱신 중 · 아래는 이전 결과/)).toBeVisible()
  await expect(page.locator('ul[inert] > li')).toHaveCount(10)
  await page.evaluate(()=>window.qaPending[1]())
  await expect(page.getByRole('status').filter({hasText:'중식 · 총 0곳'})).toBeVisible()
})
