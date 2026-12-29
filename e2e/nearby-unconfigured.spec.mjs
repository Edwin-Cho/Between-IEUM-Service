import { test, expect } from '@playwright/test'

test('no key: never request location or show a substitute restaurant; keyboard switch back to menu', async ({ page }) => {
  const sdkRequests = []
  page.on('request', req => { if (req.url().includes('dapi.kakao.com')) sdkRequests.push(req.url()) })
  await page.addInitScript(() => {
    window.__qaGeoCalls = 0
    Object.defineProperty(navigator, 'geolocation', { configurable:true,value:{getCurrentPosition(){window.__qaGeoCalls++}} })
  })
  await page.goto('/recommend')
  await page.getByRole('tab', {name:'메뉴만 추천'}).press('ArrowRight')
  await expect(page.getByRole('tab',{name:'내 위치로 식당 찾기'})).toBeFocused()
  await expect(page.getByText(/카카오맵이 연결되어 있지 않아/)).toBeVisible()
  await expect(page.getByRole('button',{name:'내 위치로 식당 추천받기'})).toHaveCount(0)
  await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
  await expect(page.getByRole('button',{name:'위치 없이 메뉴 고르기'})).toHaveCount(0)
  await page.getByRole('tab',{name:'내 위치로 식당 찾기'}).press('Enter')
  await page.getByRole('tab',{name:'내 위치로 식당 찾기'}).press('ArrowLeft')
  await expect(page.getByRole('tab',{name:'메뉴만 추천'})).toBeFocused()
  await expect(page.getByRole('button',{name:'오늘의 메뉴 추천받기'})).toBeVisible()
  expect(await page.evaluate(()=>window.__qaGeoCalls)).toBe(0)
  expect(sdkRequests).toHaveLength(0)
})
