import { test, expect } from '@playwright/test'
import { fixturePin, stubKakao } from './kakao-sdk-fixture.mjs'

test('Kakao search results never display generated restaurant photos', async ({ page }) => {
  await stubKakao(page)
  await page.goto('/restaurants')
  const row = page.locator('#restaurant-card-' + fixturePin.id)
  await expect(row.getByText(fixturePin.name)).toBeVisible()
  await expect(page.locator('main img[src*="/demo-media/"]')).toHaveCount(0)
  await expect(row.getByText(/AI 예시/)).toHaveCount(0)
})
