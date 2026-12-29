import { expect, test } from '@playwright/test'

test('menu gallery discloses AI examples, loads four distinct dishes per cuisine, and stays out of nearby results', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/recommend')
  const gallery = page.getByRole('region', { name: '메뉴 사진첩' })
  const toggle = gallery.getByRole('button', { name: /메뉴 사진첩/ })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(gallery.locator('li')).toHaveCount(0)
  await toggle.press('Enter')
  await expect(gallery.getByText(/실제 식당에서 찍은 사진이나 카카오맵 검색 결과가 아니에요/)).toBeVisible()
  const seen = new Set()
  for (const cuisine of ['한식', '일식', '중식', '양식', '분식', '디저트']) {
    await gallery.getByRole('button', { name: cuisine, exact: true }).click()
    const group = gallery.getByRole('list', { name: `${cuisine} 메뉴 예시` })
    const photos = group.locator('img')
    await expect(photos).toHaveCount(4)
    await expect.poll(() => photos.evaluateAll(imgs => imgs.every(img => img.complete && img.naturalWidth > 0))).toBe(true)
    for (const url of await photos.evaluateAll(imgs => imgs.map(img => new URL(img.src).pathname))) {
      expect(url).toMatch(/^\/demo-media\/food\/[a-z-]+\.webp$/)
      expect(seen.has(url)).toBe(false)
      seen.add(url)
    }
    expect((await group.locator('figcaption').allTextContents()).every(Boolean)).toBe(true)
  }
  expect(seen.size).toBe(24)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('tab', { name: '주변 가게 추천' }).click()
  await expect(page.locator('img[src^="/demo-media/food/"]')).toHaveCount(0)
})

test('sushi and skewers are both Japanese but only sushi gets the sushi photo in the draw and result', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/recommend')
  await page.getByRole('button', { name: '추천 조건 설정 (선택 사항)' }).click()
  const exclusions = page.getByRole('group', { name: '제외할 메뉴' })
  for (const category of ['삼겹살', '닭갈비', '전골', '보쌈', '중식', '양식', '기타']) {
    await exclusions.getByRole('button', { name: category, exact: true }).click()
  }
  await page.getByRole('button', { name: '오늘의 메뉴 추천받기' }).click()
  const reel = page.getByTestId('menu-reel')
  await expect(reel.locator('[data-menu-id="rec-japanese-1"] img').first()).toHaveAttribute('src', '/demo-media/food/nigiri.webp')
  await expect(reel.locator('[data-menu-id="rec-japanese-2"] img[src^="/demo-media/food/"]')).toHaveCount(0)
  const result = page.getByTestId('menu-result')
  const checkResult = async () => {
    await expect(result).toBeVisible()
    const id = await result.getAttribute('data-menu-id')
    if (id === 'rec-japanese-1') {
      await expect(result.locator('img')).toHaveAttribute('src', '/demo-media/food/nigiri.webp')
      await expect(result.getByText(/초밥 · AI 예시 이미지/)).toBeVisible()
    } else {
      expect(id).toBe('rec-japanese-2')
      await expect(result.locator('img[src^="/demo-media/food/"]')).toHaveCount(0)
    }
    return id
  }
  const first = await checkResult()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: '다른 메뉴 다시 뽑기' }).click()
  expect(await checkResult()).not.toBe(first)
})
