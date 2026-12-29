import { test, expect } from '@playwright/test'

async function indicatorStyle(rail, indicator, choice) {
  await expect(rail.getByRole('button', { name: choice, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(indicator).toHaveCSS('opacity', '1')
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
test('manual selection of the current restaurant district cancels a pending location response', async ({ page }) => {
  await page.addInitScript(() => {
    window.qaGeoCalls = 0
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', {
      value: success => { window.qaGeoCalls++; window.qaResolveGeo = success },
    })
  })
  await page.goto('/restaurants')
  const district = page.getByRole('combobox', { name: '검색 권역' })
  const chooseCurrent = async () => {
    await district.click()
    await page.getByRole('option', { name: '강남 (서울 강남구)', exact: true }).click()
  }
  await expect(page.getByRole('heading', { name: '강남 화로 숙성 삼겹' })).toBeVisible()
  await chooseCurrent()
  expect(await page.evaluate(() => window.qaGeoCalls)).toBe(0)
  await page.getByRole('button', { name: '내 위치로 검색', exact: true }).click()
  await expect.poll(() => page.evaluate(() => window.qaGeoCalls)).toBe(1)
  await chooseCurrent()
  await page.evaluate(() => window.qaResolveGeo({ coords: { latitude: 37.5445, longitude: 127.0561 } }))
  await expect(district).toHaveAccessibleDescription('강남 (서울 강남구)')
  await expect(page.getByRole('heading', { name: '강남 화로 숙성 삼겹' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '성수 연무장 돼지집' })).toHaveCount(0)
  expect(await page.evaluate(() => window.qaGeoCalls)).toBe(1)
})