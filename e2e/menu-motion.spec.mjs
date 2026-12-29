import { expect, test } from '@playwright/test'

test('mobile draw moves image tiles, decelerates, stops on the selected item, and announces once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/recommend')
  await page.getByRole('button', { name: '추천 조건 설정 (선택 사항)' }).click()
  await page.getByRole('group', { name: '제외할 메뉴' }).getByRole('button', { name: '삼겹살' }).click()
  const draw = page.getByRole('button', { name: '오늘의 메뉴 추천받기' })
  await draw.evaluate((button) => { button.click(); button.click() })
  const reel = page.getByTestId('menu-reel')
  await expect(reel).toBeVisible()
  await expect(page.getByRole('button', { name: '메뉴 고르는 중…' })).toBeDisabled()
  await expect(page.getByTestId('menu-announcement')).toBeEmpty()
  const measurements = await page.getByTestId('menu-reel-track').evaluate((track) => {
    const winner = track.querySelector('[data-reel-stop="true"]')
    const animation = track.getAnimations().find((candidate) => candidate.animationName)
    if (!winner || !animation) throw new Error('Expected an animated reel and chosen stopping tile')
    const duration = animation.effect.getTiming().duration
    animation.pause()
    const stage = track.parentElement
    const center = stage.getBoundingClientRect().left + stage.clientWidth / 2
    const read = (time) => {
      animation.currentTime = time
      const rect = track.getBoundingClientRect()
      return rect.left
    }
    const start = read(0)
    const first = read(duration / 4)
    const near = read(duration * .75)
    const stop = read(duration)
    const winnerBounds = winner.getBoundingClientRect()
    return {
      duration, fast: start - first, slow: near - stop,
      centerError: Math.abs(winnerBounds.left + winnerBounds.width / 2 - center),
      winner: winner.dataset.menuId,
      allEligible: [...track.querySelectorAll('[data-menu-id]')].every((item) => !item.dataset.menuId.startsWith('rec-samgyeop')),
      images: track.querySelectorAll('img').length,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    }
  })
  expect(measurements.duration).toBeGreaterThan(1300)
  expect(measurements.fast).toBeGreaterThan(measurements.slow + 40)
  expect(measurements.centerError).toBeLessThanOrEqual(2)
  expect(measurements.images).toBeGreaterThan(3)
  expect(measurements.allEligible).toBe(true)
  expect(measurements.overflow).toBeLessThanOrEqual(0)
  const result = page.getByTestId('menu-result')
  await expect(result).toHaveAttribute('data-menu-id', measurements.winner)
  await expect(page.getByTestId('menu-reveal-burst')).toBeVisible()
  await expect(page.getByTestId('menu-announcement')).toContainText('추천 메뉴는')
  await expect(page.getByRole('region', { name: '최근 추천 기록' }).getByRole('button')).toHaveCount(1)
  await expect(page.getByRole('link', { name: '이 메뉴로 열린 모임 보기' })).toHaveAttribute('href', /status=OPEN/)
})

test('desktop reduced motion skips reel and excludes repeat on a new draw', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/recommend')
  await page.getByRole('button', { name: '오늘의 메뉴 추천받기' }).click()
  const result = page.getByTestId('menu-result')
  await expect(result).toBeVisible()
  await expect(page.getByTestId('menu-reel')).toHaveCount(0)
  const first = await result.getAttribute('data-menu-id')
  expect(first).toBeTruthy()
  const animations = await page.getByTestId('menu-reveal-burst').evaluate((el) => el.getAnimations({ subtree: true }).length)
  expect(animations).toBe(0)
  await page.getByRole('button', { name: '다른 메뉴 다시 뽑기' }).click()
  await expect(result).not.toHaveAttribute('data-menu-id', first)
  await expect(page.getByTestId('menu-reel')).toHaveCount(0)
})

test('navigation during a draw cancels the pending result', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/recommend')
  await page.getByRole('button', { name: '오늘의 메뉴 추천받기' }).click()
  await expect(page.getByTestId('menu-reel')).toBeVisible()
  await page.getByRole('link', { name: '모임 탐색', exact: true }).first().click()
  await expect(page).toHaveURL(/\/$/)
  await page.waitForTimeout(1650)
  await page.getByRole('link', { name: '메뉴 추천', exact: true }).first().click()
  await expect(page.getByRole('button', { name: '오늘의 메뉴 추천받기' })).toBeVisible()
  await expect(page.getByTestId('menu-result')).toHaveCount(0)
})
