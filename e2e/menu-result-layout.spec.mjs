import { test, expect } from '@playwright/test'

async function geometry(page) {
  return page.evaluate(() => {
    const box = element => {
      const r = element.getBoundingClientRect()
      return { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }
    }
    return {
      stage: box(document.querySelector('[data-testid="menu-stage"]')),
      trigger: box(document.querySelector('[aria-labelledby="recommend-options-title"] button')),
      gallery: box(document.querySelector('section[aria-label="메뉴 사진첩"]')),
      scrollY,
      overflow: document.documentElement.scrollWidth - innerWidth,
    }
  })
}

function expectStable(start, now) {
  for (const name of ['stage', 'trigger', 'gallery']) {
    for (const key of ['x', 'y', 'w', 'h']) {
      expect(Math.abs(start[name][key] - now[name][key]), name + '.' + key).toBeLessThanOrEqual(1)
    }
  }
  expect(Math.abs(now.scrollY - start.scrollY)).toBeLessThanOrEqual(1)
  expect(now.overflow).toBeLessThanOrEqual(0)
}

for (const width of [320, 390, 768, 1024, 1440]) {
  test('menu draw keeps the frame, original control and gallery fixed at ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/recommend')
    const draw = page.getByRole('button', { name: '오늘의 메뉴 추천받기', exact: true })
    await draw.focus()
    await page.evaluate(async () => {
      await document.fonts.ready
      // Measure the draw, not the independent page-navigation entrance.
      await Promise.all(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished))
      scrollTo({ top: 70, behavior: 'instant' })
    })
    const before = await geometry(page)
    await page.keyboard.press('Enter')
    await expect(page.getByTestId('menu-reel')).toBeVisible()
    expectStable(before, await geometry(page))
    const result = page.getByTestId('menu-result')
    await expect(result).toBeVisible()
    await result.locator('img').evaluate(img => img.decode())
    expectStable(before, await geometry(page))
    const again = page.getByRole('button', { name: '다른 메뉴 다시 뽑기' })
    await expect(again).toBeFocused()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Enter')
      await expect(page.getByTestId('menu-reel')).toHaveCount(0)
      expectStable(before, await geometry(page))
    }
    const history = page.getByRole('region', { name: '최근 추천 기록' })
    await expect(history.getByRole('button')).toHaveCount(5)
    await expect(again).toBeFocused()
    for (const action of await result.getByRole('link').all()) {
      const inside = await action.evaluate(el => {
        const p = el.closest('[data-testid="menu-stage"]').getBoundingClientRect(), r = el.getBoundingClientRect()
        return r.left >= p.left && r.right <= p.right && r.top >= p.top && r.bottom <= p.bottom
      })
      expect(inside).toBe(true)
    }
  })
}

test('narrow screen fits a long menu, both actions and the relaxed-criteria note without jumping', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/recommend')
  await page.getByRole('button', { name: '추천 조건 설정 (선택 사항)' }).click()
  const excluded = page.getByRole('group', { name: '제외할 메뉴' })
  for (const name of ['삼겹살','닭갈비','전골','보쌈','일식','중식','양식']) {
    await excluded.getByRole('button', { name, exact: true }).click()
  }
  await page.getByRole('button', { name: '야식/술안주', exact: true }).click()
  await page.getByRole('button', { name: '20,000원대', exact: true }).click()
  await page.getByRole('button', { name: '추천 조건 접기' }).click()
  const draw = page.getByRole('button', { name: '오늘의 메뉴 추천받기', exact: true })
  await draw.focus()
  const before = await geometry(page)
  await page.keyboard.press('Enter')
  const result = page.getByTestId('menu-result')
  await expect(result.getByRole('heading')).toHaveText('인도 커리 2종 + 갈릭난 & 탄두리')
  await expect(result.getByText(/두 조건만 완화/)).toBeVisible()
  await expect(result.getByRole('link')).toHaveCount(2)
  expectStable(before, await geometry(page))
})
