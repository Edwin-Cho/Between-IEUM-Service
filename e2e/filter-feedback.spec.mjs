import { test, expect } from '@playwright/test'

// The marker is relative to scrollable/wrapping controls, not the document viewport.
async function expectMarkerAtSelection(rail, button) {
  await expect(button).toHaveAttribute('aria-pressed', 'true')
  await expect(rail.locator('button[aria-pressed="true"]')).toHaveCount(1)
  await expect.poll(() => rail.evaluate(node => {
    const marker = node.querySelector('[data-filter-marker]').getBoundingClientRect()
    const control = node.querySelector('[aria-pressed="true"]').getBoundingClientRect()
    return marker.width > 0 && Math.abs((marker.left + marker.right - control.left - control.right) / 2) < 2
      && Math.abs(marker.bottom - control.bottom) < 2
  })).toBe(true)
}

test('restaurant feedback separates typed and applied keywords and follows the selected menu', async ({ page }) => {
  await page.goto('/restaurants')
  const rail = page.getByRole('group', { name: '메뉴 카테고리 필터' })
  await expectMarkerAtSelection(rail, rail.getByRole('button', { name: '전체' }))
  const category = rail.getByRole('button', { name: '삼겹살', exact: true })
  await category.focus()
  await page.keyboard.press('Enter')
  await expectMarkerAtSelection(rail, category)
  await expect(category).toBeFocused()
  const summary = page.getByRole('status').filter({ hasText: /총 \d+곳/ })
  await expect(summary).toContainText('삼겹살 · 총')
  const search = page.locator('#restaurant-keyword')
  await search.fill('NO_RESULT_FEEDBACK_QA')
  const pending = page.getByText(/검색어를 바꿨어요/)
  await expect(pending).toBeVisible()
  await expect(summary).not.toContainText('NO_RESULT_FEEDBACK_QA')
  await search.press('Enter')
  await expect(pending).toHaveCount(0)
  await expect(summary).toContainText('NO_RESULT_FEEDBACK_QA · 총 0곳')
  await page.getByRole('button', { name: '검색 필터 초기화', exact: true }).click()
  await expect(search).toBeFocused()
  await expectMarkerAtSelection(rail, rail.getByRole('button', { name: '전체' }))
})

test('support status is named in the result and the marker respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기', exact: true }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
  await page.goto('/support')
  const rail = page.getByRole('group', { name: '문의 처리 상태 필터' })
  const choice = rail.getByRole('button', { name: /^검토 중/ })
  await choice.click()
  await expectMarkerAtSelection(rail, choice)
  await expect(page.getByRole('status').filter({ hasText: '검토 중 · 문의 0건' })).toBeVisible()
  expect(await rail.locator('[data-filter-marker]').evaluate(node =>
    getComputedStyle(node).transitionDuration.split(',').every(value => parseFloat(value) === 0))).toBe(true)
})

test('partner disclosure hides controls from keyboard and reports real applied conditions after reset', async ({ page }) => {
  await page.goto('/partners')
  const toggle = page.locator('[aria-controls="partner-extra-filters"]')
  const select = page.locator('#partner-menu')
  await expect(select).toBeHidden()
  await toggle.click()
  await select.selectOption('삼겹살')
  const summary = page.getByRole('status').filter({ hasText: /식당 혜택/ })
  await expect(summary).toContainText(/필터 1개 · 총 \d+개의 식당 혜택/)
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(select).toBeHidden()
  await toggle.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '메뉴 필터 해제' })).toBeFocused()
  await page.getByRole('button', { name: '필터 초기화', exact: true }).click()
  await expect(page.locator('#partner-region')).toBeFocused()
  await expect(summary).toContainText(/필터 없음 · 총 \d+개의 식당 혜택/)
})
