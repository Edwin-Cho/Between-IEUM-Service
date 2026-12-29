import { test, expect } from '@playwright/test'

const menuTab = page => page.getByRole('group', { name: '메뉴 빠르게 고르기', exact: true })
const offset = indicator => indicator.evaluate(el => el.style.getPropertyValue('--indicator-x'))
async function fitsViewport(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`home menu and route indicators move, stay keyboard-operable and fit ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/')
    const nav = page.getByRole('navigation', { name: viewport.width < 768 ? '모바일 주요 메뉴' : '주요 메뉴', exact: true })
    await expect(nav.getByRole('link', { name: '모임 탐색' })).toHaveAttribute('aria-current', 'page')
    const navIndicator = page.getByTestId(viewport.width < 768 ? 'mobile-nav-indicator' : 'desktop-nav-indicator')
    const menuIndicator = page.getByTestId('menu-selection-indicator')
    const firstCard = page.locator('main li:has(a[href^="/meetings/"])').first()
    await expect(firstCard).toBeVisible()
    await expect.poll(() => firstCard.locator('img').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true)
    await expect(menuIndicator).toHaveCSS('opacity', '1')
    await expect(navIndicator).toHaveCSS('opacity', '1')
    const firstCardBox = await firstCard.boundingBox()
    const bottom = viewport.width < 768 ? (await nav.boundingBox()).y : viewport.height
    expect(firstCardBox.y + firstCardBox.height).toBeLessThanOrEqual(bottom + 1)
    const initialMenuX = await offset(menuIndicator)
    const initialNavX = await offset(navIndicator)
    expect(await menuIndicator.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration))).toBeGreaterThan(0)
    await fitsViewport(page)

    const all = menuTab(page).getByRole('button', { name: '전체', exact: true })
    await expect(all).toHaveAttribute('aria-pressed', 'true')
    const pork = menuTab(page).getByRole('button', { name: '삼겹살', exact: true })
    await pork.click()
    await expect(pork).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 })
    await expect(all).toHaveAttribute('aria-pressed', 'false')
    await expect.poll(() => new URL(page.url()).searchParams.get('menu')).toBe('삼겹살')
    await expect.poll(() => offset(menuIndicator)).not.toBe(initialMenuX)

    if (viewport.width < 768) {
      const more = menuTab(page).getByRole('combobox', { name: '전체 메뉴', exact: true })
      await more.focus()
      await more.press('Enter')
      await more.press('End')
      await more.press('Enter')
      await expect(more).toBeFocused()
      await expect(more).toContainText('기타')
    } else {
      const other = menuTab(page).getByRole('button', { name: '기타', exact: true })
      await other.focus()
      await page.keyboard.press('Enter')
      await expect(other).toBeFocused()
      await expect(other).toHaveAttribute('aria-pressed', 'true', { timeout: 1500 })
    }
    await expect.poll(() => new URL(page.url()).searchParams.get('menu')).toBe('기타')
    await fitsViewport(page)

    await nav.getByRole('link', { name: '맛집 탐방', exact: true }).click()
    await expect(nav.getByRole('link', { name: '맛집 탐방', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect.poll(() => offset(navIndicator)).not.toBe(initialNavX)
    await fitsViewport(page)
    await nav.getByRole('link', { name: '모임 탐색', exact: true }).click()
    await expect(nav.getByRole('link', { name: '모임 탐색', exact: true })).toHaveAttribute('aria-current', 'page')
    await expect.poll(() => offset(navIndicator)).toBe(initialNavX)
    await fitsViewport(page)
  })
}

test('reduced-motion preference disables indicator animation without disabling menu selection', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const menuIndicator = page.getByTestId('menu-selection-indicator')
  const navIndicator = page.getByTestId('mobile-nav-indicator')
  await expect(menuIndicator).toHaveCSS('opacity', '1')
  await expect(navIndicator).toHaveCSS('opacity', '1')
  for (const indicator of [menuIndicator, navIndicator]) {
    const durations = await indicator.evaluate(el => getComputedStyle(el).transitionDuration.split(',').map(s => parseFloat(s)))
    expect(durations.every(value => value === 0)).toBe(true)
  }
  const first = await offset(menuIndicator)
  const choice = menuTab(page).getByRole('button', { name: '닭갈비', exact: true })
  await choice.click()
  await expect(choice).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => offset(menuIndicator)).not.toBe(first)
  await fitsViewport(page)
})


test('empty feed never displays a no-results message while retrieving a new filter', async ({ page }) => {
  await page.goto('/?q=unlikely-qa-no-match-985641')
  await expect(page.getByText('조건에 맞는 모임이 없어요', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    window.feedContradiction = false
    const feed = document.querySelector('section[data-feed-loading], section:has(#feed-title)') ?? document.querySelector('main')
    const observe = () => {
      const pending = document.querySelector('[data-feed-loading="true"]')
      if (pending && pending.textContent.includes('조건에 맞는 모임이 없어요')) window.feedContradiction = true
    }
    new MutationObserver(observe).observe(feed, { subtree: true, childList: true, attributes: true })
  })
  await page.getByRole('button', { name: '필터 초기화', exact: true }).first().click()
  await expect(page.locator('main li:has(a[href^="/meetings/"])').first()).toBeVisible()
  expect(await page.evaluate(() => window.feedContradiction)).toBe(false)
})