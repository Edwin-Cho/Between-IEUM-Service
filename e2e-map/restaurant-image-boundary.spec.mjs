import { test, expect } from '@playwright/test'
import { fixturePin, stubKakao } from './kakao-sdk-fixture.mjs'

test('Kakao search results never display generated restaurant photos', async ({ page }) => {
  await stubKakao(page)
  await page.goto('/restaurants')
  await page.getByRole('combobox', {name:'검색 권역'}).fill('강남구')
  await page.getByRole('option', {name:'서울특별시 강남구',exact:true}).click()
  const row = page.locator('#restaurant-card-' + fixturePin.id)
  await expect(row.getByText(fixturePin.name)).toBeVisible()
  await expect(page.locator('main img[src*="/demo-media/"]')).toHaveCount(0)
  await expect(row.getByText(/AI 예시/)).toHaveCount(0)
})
