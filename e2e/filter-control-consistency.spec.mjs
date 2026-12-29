import { test, expect } from '@playwright/test'

async function indicatorStyle(rail, indicator, choice) {
  const pressed = rail.getByRole('button', { name: choice, exact: true })
  await expect(pressed).toHaveAttribute('aria-pressed', 'true')
  await expect(indicator).toHaveCSS('opacity', '1')
  // The custom property is updated before the 240ms width/transform transition finishes.
  // Wait for the actual marker to arrive at its target, not just for the target to change.
  await expect.poll(() => indicator.evaluate(el => {
    const selected = el.parentElement?.querySelector('button[aria-pressed="true"]')
    if (!selected || el.getAnimations().some(animation => animation.pending || animation.playState === 'running')) return false
    const marker = el.getBoundingClientRect(), pill = selected.getBoundingClientRect()
    return Math.abs(marker.left - pill.left) <= 1 && Math.abs(marker.top - pill.top) <= 1 &&
      Math.abs(marker.width - pill.width) <= 1 && Math.abs(marker.height - pill.height) <= 1
  })).toBe(true)
  return indicator.evaluate(el => {
    const style = getComputedStyle(el), line = getComputedStyle(el, '::after')
    return { color: line.backgroundColor, height: line.height, bottom: line.bottom, width: line.width, radius: line.borderRadius,
      transform: line.transform, duration: style.transitionDuration, easing: style.transitionTimingFunction }
  })
}

for (const width of [390, 1440]) {
  test(`home and restaurant pills use the same underline design and actual sliding motion (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/')
    const home = page.getByRole('group', { name: '메뉴 빠르게 고르기' })
    const homeIndicator = home.getByTestId('menu-selection-indicator')
    await expect(homeIndicator).toHaveCSS('opacity', '1')
    const start = await homeIndicator.evaluate(el => el.style.getPropertyValue('--indicator-x'))
    await home.getByRole('button', { name: '삼겹살', exact: true }).click()
    await expect.poll(() => homeIndicator.evaluate(el => el.style.getPropertyValue('--indicator-x'))).not.toBe(start)
    const baseline = await indicatorStyle(home, homeIndicator, '삼겹살')
    expect(baseline.height).toBe('3px')
    expect(baseline.bottom).toBe('-4px')
    expect(parseFloat(baseline.duration)).toBeGreaterThan(0)
    await page.goto('/restaurants')
    const rail = page.getByRole('group', { name: '메뉴 카테고리 필터' })
    const marker = rail.locator('[data-filter-marker]')
    await expect(marker).toHaveCSS('opacity', '1')
    const initial = await marker.evaluate(el => [el.style.getPropertyValue('--indicator-x'), el.style.getPropertyValue('--indicator-y')])
    await rail.getByRole('button', { name: '삼겹살', exact: true }).click()
    await expect.poll(() => marker.evaluate(el => [el.style.getPropertyValue('--indicator-x'), el.style.getPropertyValue('--indicator-y')])).not.toEqual(initial)
    const actual = await indicatorStyle(rail, marker, '삼겹살')
    expect(actual).toEqual(baseline)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await marker.evaluate(el => getComputedStyle(el).transitionDuration.split(',').every(x => parseFloat(x) === 0))).toBe(true)
  })
}
test('offline samples never collect real location even after keyboard focus', async ({ page }) => {
  await page.addInitScript(() => {
    window.qaGeoCalls = 0
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: () => { window.qaGeoCalls++ } })
  })
  await page.goto('/restaurants')
  const field = page.getByRole('combobox', { name: '검색 권역' })
  await field.fill('강남구')
  await page.getByRole('option', { name: '서울특별시 강남구', exact: true }).click()
  await expect(page.getByRole('button', { name: '내 위치로 검색', exact: true })).toBeDisabled()
  await expect(page.getByRole('heading', { name: '강남 화로 숙성 삼겹' })).toBeVisible()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => window.qaGeoCalls)).toBe(0)
})
