import { expect, test } from '@playwright/test'

const widths = [320, 360, 390, 430, 768, 1440]
const publicRoutes = ['/', '/restaurants', '/recommend', '/partners', '/support', '/profile', '/matches', '/insights', '/guide']

for (const width of widths) {
  test(`shared navigation, footer and category controls fit ${width}px without a sideways gesture`, async ({ page }) => {
    const mobile = width < 768
    await page.setViewportSize({ width, height: 844 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const path of publicRoutes) {
      await page.goto(path)
      await expect(page.locator('main h1').first()).toBeVisible()
      const nav = page.getByRole('navigation', { name: mobile ? '모바일 주요 메뉴' : '주요 메뉴', exact: true })
      await expect(nav).toBeVisible()
      const checks = await nav.evaluate(nav => {
        const controls = [...nav.querySelectorAll('a,button')].filter(el => el.getClientRects().length > 0)
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          allFit: controls.every(el => {
            const r = el.getBoundingClientRect()
            return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 44
          }),
        }
      })
      expect(checks, path).toEqual({ overflow: 0, allFit: true })
      if (path === '/' || path === '/restaurants') {
        const rail = page.getByRole('group', { name: path === '/' ? '메뉴 빠르게 고르기' : '메뉴 카테고리 필터', exact: true })
        const choices = rail.getByRole('button')
        await expect(choices.last()).toBeVisible()
        if (mobile) {
          await expect(choices).toHaveCount(width < 375 ? 2 : 3)
          const more = rail.getByRole('combobox', { name: '전체 메뉴', exact: true })
          await expect(more).toContainText('전체 메뉴')
          const geometry = await rail.evaluate(el => {
            const rects = [...el.querySelectorAll('button')].map(b => b.getBoundingClientRect())
            return { fits: rects.every(r => r.left >= -1 && r.right <= innerWidth + 1 && r.width >= 44 && r.height >= 44),
              singleRow: rects.every(r => Math.abs(r.top - rects[0].top) <= 1) }
          })
          expect(geometry, path).toEqual({ fits: true, singleRow: true })
          await more.scrollIntoViewIfNeeded()
          await more.focus()
          await more.press('Enter')
          const list = page.getByRole('listbox', { name: '전체 메뉴', exact: true })
          await expect(list.getByRole('option')).toHaveCount(9)
          await more.press('End')
          await more.press('Escape')
          await expect(list).toBeHidden()
          await expect(more).toBeFocused()
          await expect(choices.first()).toHaveAttribute('aria-pressed', 'true')
          await more.click()
          await list.getByRole('option', { name: '일식', exact: true }).click()
          await expect(more).toContainText('일식')
          await expect(more).toBeFocused()
          await expect(rail.locator('button[aria-pressed="true"]')).toHaveCount(0)
          await more.press('Enter')
          await expect(list.getByRole('option', { name: '일식' })).toHaveAttribute('aria-selected', 'true')
          await more.press('Escape')
          await choices.first().click()
          await expect(more).toContainText('전체 메뉴')
        } else {
          await expect(choices).toHaveCount(9)
          await expect(rail.getByRole('combobox')).toHaveCount(0)
        }
      }
    }
    const footer = page.getByRole('contentinfo')
    const links = footer.getByRole('navigation', { name: '바닥글 메뉴' })
    const toggle = footer.getByRole('button', { name: '전체 메뉴' })
    if (mobile) {
      await expect(links).toBeHidden()
      const footerBox = await footer.boundingBox()
      expect(footerBox.height).toBeLessThanOrEqual(130)
      await toggle.focus()
      await toggle.press('Enter')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect(links.getByRole('link', { name: '고객 소통 창구' })).toBeVisible()
      await expect(links.getByRole('link', { name: '이용 안내' })).toHaveAttribute('href', '/guide')
      await toggle.press('Space')
      await expect(links).toBeHidden()
      await expect(toggle).toBeFocused()
    } else {
      await expect(toggle).toBeHidden()
      await expect(links.getByRole('link', { name: '고객 소통 창구' })).toBeVisible()
    }
  })
}
