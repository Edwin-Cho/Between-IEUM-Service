import { test, expect } from '@playwright/test'

for (const width of [320,390,768,1440]) {
  test('fictional cases remain isolated from real meetings and fit ' + width + 'px', async ({page}) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await expect(page.getByRole('link',{name:/강남역 삼겹살 2인분/})).toBeVisible()
    const rawBefore = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.map(m => m.id))
    const examples = page.getByRole('region', { name: '예시 모임 100건' })
    await expect(examples).toBeVisible()
    await expect(examples.getByText(/실제 모집글이 아니며 참여·채팅은 불가능/)).toBeVisible()
    await examples.getByRole('button', { name: '예시 펼치기' }).click()
    await expect(examples.getByRole('listitem')).toHaveCount(12)
    await expect(examples.getByRole('link')).toHaveCount(0)
    await expect(examples.getByText('예시', {exact:true})).toHaveCount(12)
    await examples.getByRole('button',{name:/예시 더 보기/}).click()
    await expect(examples.getByRole('listitem')).toHaveCount(24)
    await expect(examples.getByRole('link')).toHaveCount(0)
    const rawAfter = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.map(m => m.id))
    expect(rawAfter).toEqual(rawBefore)
    expect(rawAfter.every(id => !id.startsWith('demo-case-'))).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
    await examples.getByRole('button', { name: '예시 접기' }).click()
    await expect(examples.getByRole('listitem')).toHaveCount(0)
  })
}

test('the examples independently follow a real menu selection but never alter real counts', async ({page}) => {
  await page.goto('/?menu=' + encodeURIComponent('일식'))
  const examples = page.getByRole('region', {name:'예시 모임 100건'})
  await examples.getByRole('button', {name:'예시 펼치기'}).click()
  const cards = examples.getByRole('listitem')
  await expect(cards.first()).toBeVisible()
  for (const card of await cards.all()) await expect(card.getByText('일식', {exact:true})).toBeVisible()
  await expect(examples.getByRole('link')).toHaveCount(0)
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.map(m => m.id))
  expect(ids.every(id => !id.startsWith('demo-case-'))).toBe(true)
})
