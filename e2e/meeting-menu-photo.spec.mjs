import { test, expect } from '@playwright/test'

const edit = '/meetings/new?edit=meeting-7'
const detail = '/meetings/meeting-7'
const customDish = '라오스 카오삐약'
const getRow = page => page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.find(m => m.id === 'meeting-7'))

async function syntheticPhoto(page) {
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 660; c.height = 360
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#914'; ctx.fillRect(0, 0, 660, 360)
    ctx.fillStyle = '#fa6'; ctx.fillRect(165, 90, 330, 180)
    return c.toDataURL('image/png').split(',')[1]
  })
  return { name: 'synthetic-food.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
}

async function signIn(page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
}

test('custom menu photo: preview, invalid replacement, cancel, save, reload, remove and undo without fake food', async ({ page }) => {
  await signIn(page)
  await page.goto(edit)
  await page.locator('#meeting-menu').selectOption('기타')
  await page.locator('#meeting-menu-name').fill(customDish)
  const src = page.getByLabel('메뉴 사진 파일')
  const preview = page.getByAltText('저장 전 메뉴 사진 미리보기')
  const registered = page.getByRole('img', { name: customDish + ' · 호스트가 등록한 메뉴 사진' })
  const food = await syntheticPhoto(page)
  // Keyboard-accessible visible chooser opens the native dialog directly, not another sheet.
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '메뉴 사진 올리기' }).click()
  await (await chooser).setFiles(food)
  await expect(preview).toBeVisible()
  await expect.poll(() => preview.evaluate(i => [i.naturalWidth, i.naturalHeight])).toEqual([512, 384])
  expect((await getRow(page)).menuPhotoUrl ?? null).toBeNull()
  // The last valid preview remains if an unsupported selection is rejected.
  await src.setInputFiles({ name: 'note.txt', mimeType: 'text/plain', buffer: Buffer.from('not a photo') })
  await expect(page.getByRole('alert').filter({ hasText: /사진/ })).toBeVisible()
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: '사진 변경 취소' }).click()
  await expect(preview).toHaveCount(0)
  await src.setInputFiles(food)
  await expect(preview).toBeVisible()
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).some(k => k.startsWith('ieum.draft.') && (sessionStorage.getItem(k) || '').includes('data:image/webp;base64,')))).toBe(true)
  await page.reload()
  await expect(preview).toBeVisible()
  await expect(page.locator('#meeting-menu-name')).toHaveValue(customDish)
  expect((await getRow(page)).menuPhotoUrl ?? null).toBeNull()
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await expect(page).toHaveURL(new RegExp(detail + '$'))
  await expect(registered).toBeVisible()
  const persisted = await getRow(page)
  expect(persisted.menuName).toBe(customDish)
  expect(persisted.menuPhotoPath).toMatch(/^user-demo\/meeting-7\/menu-.+\.webp$/)
  await page.reload()
  await expect.poll(() => registered.evaluate(i => [i.naturalWidth, i.naturalHeight])).toEqual([512, 384])

  await page.goto(edit)
  const existing = page.getByAltText('현재 등록된 메뉴 사진')
  await expect(existing).toBeVisible()
  await page.getByRole('button', { name: '사진 빼기' }).click()
  await expect(existing).toHaveCount(0)
  expect((await getRow(page)).menuPhotoPath).toEqual(persisted.menuPhotoPath)
  await page.getByRole('button', { name: '사진 변경 취소' }).click()
  await expect(existing).toBeVisible()
  await page.getByRole('button', { name: '사진 빼기' }).click()
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await expect(page).toHaveURL(new RegExp(detail + '$'))
  await expect(page.getByText('메뉴 사진 없음', {exact: true})).toBeVisible()
  await expect(registered).toHaveCount(0)
  expect((await getRow(page)).menuPhotoPath ?? null).toBeNull()
})

test('new meeting: real category examples, then custom dish and host upload with an official district', async ({page}) => {
  await signIn(page)
  await page.goto('/meetings/new')
  await page.locator('#meeting-title').fill('직접 만든 카오삐약 모임')
  const menu = page.locator('#meeting-menu')
  // One photographic series for all seven fixed categories; 기타 invents no dish.
  for (const [category, id] of [['삼겹살','samgyeop'],['닭갈비','dakgalbi'],['전골','jeongol'],['보쌈','bossam'],['일식','japanese'],['중식','chinese'],['양식','western']]) {
    await menu.selectOption(category)
    const image = page.locator('form img[src="/demo-media/menu-sets/rec-' + id + '-1.webp"]')
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate(i => [i.naturalWidth, i.naturalHeight])).toEqual([1200, 900])
    await expect(page.locator('form').getByText('AI 메뉴 예시', {exact:true})).toBeVisible()
  }
  await menu.selectOption('기타')
  await page.locator('#meeting-menu-name').fill(customDish)
  await expect(page.locator('form img[src*="/demo-media/menu-sets/"]')).toHaveCount(0)
  await page.getByLabel('메뉴 사진 파일').setInputFiles(await syntheticPhoto(page))
  await expect(page.getByAltText('저장 전 메뉴 사진 미리보기')).toBeVisible()
  await page.locator('#meeting-region').fill('서울 성동구')
  await page.getByRole('option', {name:'서울특별시 성동구', exact:true}).click()
  await page.locator('#meeting-place').fill('테스트 식당 입구')
  const date = await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate()+7)
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-')
  })
  await page.locator('#meeting-date').fill(date)
  await page.locator('#meeting-time').fill('12:30')
  await page.getByRole('button',{name:'모임 등록',exact:true}).click()
  await expect(page).toHaveURL(/\/meetings\/meeting-[a-f0-9-]+$/)
  const info=page.getByRole('article',{name:'모임 정보'})
  await expect(info.getByRole('img',{name:customDish + ' · 호스트가 등록한 메뉴 사진'})).toBeVisible()
  await expect(info.getByText(customDish,{exact:true})).toBeVisible()
  await expect(info.getByText(/테스트 식당 입구/).first()).toBeVisible()
})

test('desktop upload field is optional and unknown dishes never inherit a stock meal photo', async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 900})
  await signIn(page)
  await page.goto(edit)
  await page.locator('#meeting-menu').selectOption('기타')
  await page.locator('#meeting-menu-name').fill(customDish)
  await expect(page.getByRole('button', { name: '메뉴 사진 올리기' })).toBeEnabled()
  await page.getByRole('button', { name: '변경사항 저장' }).click()
  await expect(page).toHaveURL(new RegExp(detail + '$'))
  const info = page.getByRole('article', {name: '모임 정보'})
  await expect(info.getByText(customDish, {exact: true})).toBeVisible()
  await expect(info.getByText('메뉴 사진 없음', {exact: true})).toBeVisible()
  await expect(info.locator('img[src*="/demo-media/menu-sets/"], img[src*="/demo-media/food/"]')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440)
})
