import { test, expect } from '@playwright/test'

test('original brand mascots stay intact on mobile and desktop; the sample album is independent', async ({ page }) => {
  for (const viewport of [{width:360,height:800},{width:1440,height:900}]) {
    await page.setViewportSize(viewport)
    await page.goto('/')
    const hero = page.locator('section[aria-labelledby="home-hero-title"]')
    const story = page.locator('section[aria-labelledby="story-title"]')
    const image = hero.locator('img')
    const mascot = story.locator('img')
    for (const [pic,source] of [[image,/hero-ieum-together(?:-[a-zA-Z0-9_]+)?\.jpg/],[mascot,/mascot-welcome(?:-[a-zA-Z0-9_]+)?\.jpg/]]) {
      await expect(pic).toHaveAttribute('src',source)
      await pic.scrollIntoViewIfNeeded()
      await expect.poll(()=>pic.evaluate(n=>n.complete && n.naturalWidth>0)).toBe(true)
    }
    await expect(hero.locator('img[src*="/demo-media/"],figure')).toHaveCount(0)
    await expect(story.locator('img[src*="/demo-media/"],figure')).toHaveCount(0)
    await expect(page.locator('figure[aria-label="이음 모임 분위기 사진첩"]')).toHaveCount(0)
    await expect(page.getByRole('button',{name:/체험용 모임 사진첩/})).toHaveAttribute('aria-expanded','false')
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width)
  }
  await page.getByRole('button',{name:/체험용 모임 사진첩/}).click()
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
