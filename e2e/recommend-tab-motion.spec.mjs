import { test, expect } from '@playwright/test'

for (const reducedMotion of ['no-preference', 'reduce']) {
  test(`recommendation mode indicator moves with selected keyboard tab (${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ reducedMotion })
    await page.addInitScript(() => {
      window.qaLocationCalls = 0
      Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { window.qaLocationCalls++ } })
    })
    await page.goto('/recommend')
    const tabs = page.getByRole('tablist', { name: '추천 방식', exact: true })
    const menu = tabs.getByRole('tab', { name: '메뉴만 추천', exact: true })
    const nearby = tabs.getByRole('tab', { name: '내 위치로 식당 찾기', exact: true })
    const indicator = tabs.locator('[data-segment-indicator]')
    await expect(menu).toHaveAttribute('aria-selected', 'true')
    await expect(indicator).toHaveCSS('opacity', '1')
    const position = () => indicator.evaluate(el => el.style.getPropertyValue('--indicator-x'))
    const before = await position()
    const durations = await indicator.evaluate(el => getComputedStyle(el).transitionDuration.split(',').map(parseFloat))
    expect(durations.some(v => v > 0)).toBe(reducedMotion === 'no-preference')
    await menu.focus()
    await page.keyboard.press('ArrowRight')
    await expect(nearby).toBeFocused()
    await expect(nearby).toHaveAttribute('aria-selected', 'true')
    await expect.poll(position).not.toBe(before)
    await expect(page.getByRole('heading', { name: '내 주변 가게 추천' })).toBeVisible()
    expect(await page.evaluate(() => window.qaLocationCalls)).toBe(0)
    await page.keyboard.press('ArrowLeft')
    await expect(menu).toBeFocused()
    await expect.poll(position).toBe(before)
    await expect(page.getByRole('button', { name: '오늘의 메뉴 추천받기' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
  })
}