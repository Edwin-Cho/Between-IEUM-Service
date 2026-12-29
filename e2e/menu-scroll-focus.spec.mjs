import { test, expect } from '@playwright/test'

// A screen reader can hear the result once without being taken away from the
// button or whatever it was reading when the animation finished.
for (const [width, height] of [[320,640],[360,780],[390,844],[430,932],[768,1024],[1440,900]]) {
  test(`menu draw leaves viewport, focus and open options under user control (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const reduced = width === 360 || width === 1440
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' })
    await page.goto('/recommend')
    const draw = page.getByRole('button', { name: '오늘의 메뉴 추천받기', exact: true })
    await expect(draw).toBeInViewport({ ratio: 1 })
    expect(await draw.evaluate(button => button.offsetHeight)).toBeGreaterThanOrEqual(44)
    await page.getByRole('button', {name:'추천 조건 설정 (선택 사항)'}).click()
    // Establish a genuine keyboard activation at a chosen, non-zero position.
    await draw.focus()
    const start = await page.evaluate(() => {
      window.scrollTo({ top: 60, behavior: 'instant' })
      const region = document.querySelector('[data-testid="menu-announcement"]')
      window.__menuWinners = []
      new MutationObserver(() => { if(region.textContent) window.__menuWinners.push(region.textContent) })
        .observe(region, { childList:true, characterData:true, subtree:true })
      return scrollY
    })
    await page.keyboard.press('Enter')
    if (!reduced) {
      const pending = page.getByRole('button', { name:'메뉴 고르는 중…' })
      await expect(pending).toBeFocused()
      await expect(pending).toBeDisabled()
      await expect(pending).toHaveAttribute('aria-busy', 'true')
      await page.keyboard.press('Enter') // no second draw even though focus is retained
    }
    expect(Math.abs(await page.evaluate(() => scrollY) - start)).toBeLessThanOrEqual(1)
    let chosen = start
    if (!reduced) {
      chosen = await page.evaluate(() => { scrollTo({top: 130, behavior:'instant'}); return scrollY })
      expect(chosen).toBeGreaterThan(start)
    }
    await expect(page.getByTestId('menu-result')).toHaveCount(1)
    await expect(page.getByRole('button',{name:'다른 메뉴 다시 뽑기'})).toBeFocused()
    await expect(page.getByRole('button',{name:'추천 조건 접기'})).toHaveAttribute('aria-expanded','true')
    expect(Math.abs(await page.evaluate(() => scrollY) - chosen)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => window.__menuWinners)).toEqual([await page.getByTestId('menu-announcement').textContent()])
    expect(await page.getByTestId('menu-announcement').textContent()).toContain('추천 메뉴는')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  })
}

test('a user can also leave the draw button during animation without focus being stolen at reveal', async ({ page }) => {
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.goto('/recommend')
  const trigger = page.getByRole('button',{name:'오늘의 메뉴 추천받기'})
  await trigger.press('Enter')
  await expect(page.getByTestId('menu-reel')).toHaveCount(1)
  await page.keyboard.press('Shift+Tab')
  const link = page.getByRole('link', { name: '맛집 탐방으로' })
  await expect(link).toBeFocused()
  await expect(page.getByTestId('menu-result')).toHaveCount(1)
  await expect(link).toBeFocused()
})
