import { test, expect } from '@playwright/test'

for (const width of [390, 1440]) {
  test(`nationwide official region options support keyboard/IME without committing search text at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('/restaurants')
    const input = page.getByRole('combobox', { name: '검색 권역' })
    await input.fill('경기 성남 분당 정자')
    const choice = page.getByRole('option', { name: '경기도 성남시 분당구 정자동', exact: true })
    await expect(choice).toBeVisible()
    await input.press('ArrowDown')
    await expect(input).toHaveAttribute('aria-activedescendant', await choice.getAttribute('id'))
    // Enter from a Korean IME composing text is not a choice.
    await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
    await expect(choice).toBeVisible()
    await input.press('Enter')
    await expect(input).toHaveValue('경기도 성남시 분당구 정자동')
    await expect(input).toHaveAttribute('aria-expanded', 'false')

    await input.fill('존재하지않는가상의법정동')
    await expect(page.getByRole('option', { name: '일치하는 법정 지역이 없어요.' })).toHaveAttribute('aria-disabled', 'true')
    await input.press('Escape')
    // Browsing a filter is transactional; escape cannot clear its committed value.
    await expect(input).toHaveValue('경기도 성남시 분당구 정자동')
    await expect(input).toBeFocused()
  })
}

test('editing a legacy meetup cannot silently keep its old location after a failed regional replacement', async ({ page }) => {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
  const original = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.find(m => m.id === 'meeting-7').location)
  await page.goto('/meetings/new?edit=meeting-7')
  const input = page.getByRole('combobox', { name: '지역', exact: true })
  await input.fill('실제목록에없는법정동')
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  await expect(input).toHaveAccessibleDescription(/공식 지역 목록에서 지역을 선택/)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.find(m => m.id === 'meeting-7').location)).toBe(original)
  await input.fill('부산 해운대구 우동')
  await page.getByRole('option', { name: '부산광역시 해운대구 우동', exact: true }).click()
  await page.locator('#meeting-place').fill('테스트 장소 입구 A')
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await expect(page).toHaveURL(/\/meetings\/meeting-7$/)
  const updated = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.find(m => m.id === 'meeting-7'))
  expect(updated.regionCode).toBe('2635010500')
  expect(updated.location).toBe('부산광역시 해운대구 우동 · 테스트 장소 입구 A')
})
