import { test, expect } from '@playwright/test'

test('home and seed detail show the same sample; the brand album is manual and attributed', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('img[src="/demo-media/studio/hero-clean-01.webp"]')).toBeVisible()
  await expect(page.locator('figure').filter({ has: page.locator('img[src="/demo-media/studio/hero-clean-01.webp"]') }).getByText(/AI 예시/)).toBeVisible()
  const first = page.locator('li').filter({ has: page.locator('a[href="/meetings/meeting-1"]') })
  const cardImage=first.locator('img')
  await expect(cardImage).toHaveAttribute('src','/demo-media/food/samgyeopsal.webp')
  const album = page.locator('figure[aria-label="이음 모임 분위기 사진첩"]')
  await album.getByRole('button',{name:'다음 분위기 사진'}).click()
  await expect(album.locator('img')).toHaveAttribute('src','/demo-media/studio/brunch-02.webp')
  await expect(album.getByText(/실제 회원이나 모임 사진이 아니에요/)).toBeVisible()
  await page.goto('/meetings/meeting-1')
  const image = page.getByRole('img',{name:'구운 삼겹살 예시'})
  await expect(image).toBeVisible()
  await expect.poll(()=>image.evaluate(n=>n.complete && n.naturalWidth>0)).toBe(true)
})

test('mock sample venue tiles label interior photos as illustrations and decode locally', async ({page}) => {
  await page.goto('/restaurants')
  const row = page.locator('#restaurant-card-sample-gn-1')
  const image = row.getByRole('img',{name:'식당 실내 분위기 예시'})
  await image.scrollIntoViewIfNeeded()
  await expect.poll(()=>image.evaluate(n=>n.complete && n.naturalWidth>0)).toBe(true)
  await expect(row.getByText('AI 예시 · 실제 매장 아님')).toBeVisible()
})
