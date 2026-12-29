import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('heading', { name: /이음체험 회원님/ })).toBeVisible()
}

async function syntheticPng(page, color) {
  const png = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = 600
    canvas.height = 300
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = fill
    ctx.fillRect(0, 0, 600, 300)
    ctx.fillStyle = '#fff'
    ctx.fillRect(250, 100, 100, 100)
    return canvas.toDataURL('image/png')
  }, color)
  return { name: 'fixture.png', mimeType: 'image/png', buffer: Buffer.from(png.split(',')[1], 'base64') }
}

function photoInput(page) {
  return page.locator('input[aria-label="프로필 사진 파일"]')
}

async function savedPhoto(page, id = 'user-demo') {
  return page.evaluate((userId) => {
    const p = JSON.parse(localStorage.getItem('ieum.mock.db.v1')).profiles.find(row => row.id === userId)
    return { path: p.avatarPath ?? null, url: p.avatarUrl ?? null }
  }, id)
}

test('synthetic profile photo preview, cancel, explicit save, reload, replace, invalid input and remove', async ({ page }) => {
  await signIn(page)
  for(const width of [320,360,390,430,768]){
    await page.setViewportSize({width,height:844})
    await expect(page.getByText(/8,192px 이하.*2,000만 픽셀 이하.*256 × 256px WebP.*512 KiB/)).toBeVisible()
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
  }
  await page.setViewportSize({width:390,height:844})
  const red = await syntheticPng(page, '#cc4433')
  const blue = await syntheticPng(page, '#3259b5')
  const preview = page.getByAltText('저장 전 원형 프로필 사진 미리보기')
  const saved = page.getByAltText('공개 프로필 사진')

  await photoInput(page).setInputFiles(red)
  await expect(preview).toBeVisible()
  expect(await preview.evaluate(e => [e.naturalWidth, e.naturalHeight])).toEqual([256, 256])
  expect(await savedPhoto(page)).toEqual({ path: null, url: null })
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(preview).toHaveCount(0)
  expect(await savedPhoto(page)).toEqual({ path: null, url: null })

  await photoInput(page).setInputFiles(red)
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: '프로필 사진 저장', exact: true }).click()
  await expect(saved).toBeVisible()
  const first = await savedPhoto(page)
  expect(first.path).toMatch(/^user-demo\/avatar-.*\.webp$/)
  expect(first.url).toMatch(/^data:image\/webp;base64,/)
  expect(Buffer.from(first.url.split(',')[1], 'base64').length).toBeLessThanOrEqual(512 * 1024)
  await page.reload()
  await expect(saved).toBeVisible()
  await expect(saved).toHaveAttribute('src', first.url)

  await photoInput(page).setInputFiles(blue)
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: '프로필 사진 저장', exact: true }).click()
  await expect.poll(async () => (await savedPhoto(page)).url).not.toEqual(first.url)
  const replacement = await savedPhoto(page)
  expect(replacement.path).not.toEqual(first.path)

  await photoInput(page).setInputFiles({ name: 'fixture.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>') })
  await expect(page.getByText('JPG, PNG, WebP 사진만 선택할 수 있어요.', { exact: true })).toBeVisible()
  await expect(preview).toHaveCount(0)
  expect(await savedPhoto(page)).toEqual(replacement)
  await photoInput(page).setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) })
  await expect(page.getByRole('alert').filter({hasText:/10,485,761바이트.*10 MiB/})).toBeVisible()
  expect(await savedPhoto(page)).toEqual(replacement)

  await page.getByRole('button', { name: '사진 삭제', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '프로필 사진을 삭제할까요?' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '사진 삭제 확인' }).click()
  await expect(saved).toHaveCount(0)
  expect(await savedPhoto(page)).toEqual({ path: null, url: null })
  await page.reload()
  await expect(saved).toHaveCount(0)
  await expect(page.getByLabel('기본 프로필 아이콘')).toBeVisible()
})

test('avatar draft is isolated when another tab switches mock accounts', async ({ page, context }) => {
  await signIn(page)
  await photoInput(page).setInputFiles(await syntheticPng(page, '#dd8822'))
  await expect(page.getByAltText('저장 전 원형 프로필 사진 미리보기')).toBeVisible()
  const other = await context.newPage()
  await other.goto('/')
  await other.evaluate(() => localStorage.setItem('ieum.mock.currentUserId', 'user-jiwoo'))
  await expect(page.getByRole('heading', { name: /지우 회원님/ })).toBeVisible()
  await expect(page.getByAltText('저장 전 원형 프로필 사진 미리보기')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '프로필 사진 저장', exact: true })).toHaveCount(0)
  expect(await savedPhoto(page, 'user-demo')).toEqual({ path: null, url: null })
  expect(await savedPhoto(page, 'user-jiwoo')).toEqual({ path: null, url: null })
  await other.close()
})

test('generated examples are opt-in, preview before saving locally, and stay removed', async ({ page }) => {
  const samplesRequested = []
  page.on('request', (request) => {
    if (request.url().includes('/demo-media/portraits/')) samplesRequested.push(request.url())
  })
  await signIn(page)
  const toggle = page.getByRole('button', { name: '체험용 프로필 사진 고르기' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  expect(samplesRequested).toHaveLength(0)
  await toggle.click()
  await expect(page.getByRole('button', { name: /^예시 사진 \d+ 미리보기$/ })).toHaveCount(24)
  await page.getByRole('button', { name: '예시 사진 24 미리보기' }).click()
  const preview = page.getByAltText('저장 전 원형 프로필 사진 미리보기')
  await expect(preview).toBeVisible()
  expect(await savedPhoto(page)).toEqual({ url: null, path: null })
  await page.getByRole('button', { name: '취소', exact: true }).click()
  await expect(preview).toHaveCount(0)
  await toggle.click()
  await page.getByRole('button', { name: '예시 사진 24 미리보기' }).click()
  await page.getByRole('button', { name: '프로필 사진 저장' }).click()
  const saved = page.getByAltText('공개 프로필 사진')
  await expect(saved).toBeVisible()
  const stored = await savedPhoto(page)
  expect(stored.url).toMatch(/^data:image\/webp;base64,/)
  expect(stored.path).toMatch(/^user-demo\/avatar-/)
  await page.reload()
  await expect(saved).toHaveAttribute('src', stored.url)
  await page.goto('/meetings/meeting-7')
  await expect(page.locator('article img[src^="data:image/webp;"]')).toHaveAttribute('src', stored.url)
  await expect(page.getByText(/AI 예시 사진/)).toHaveCount(0)
  await page.goto('/profile')
  await page.getByRole('button', { name: '사진 삭제', exact: true }).click()
  await page.getByRole('button', { name: '사진 삭제 확인' }).click()
  await expect(page.getByLabel('기본 프로필 아이콘')).toBeVisible()
  await page.goto('/meetings/meeting-7')
  await expect(page.getByText('모임 호스트', { exact: true })).toBeVisible()
  await expect(page.locator('article img[src*="/demo-media/portraits/"]')).toHaveCount(0)
})

test('demo host portrait appears on seed meeting detail but not after explicit deletion', async ({ page }) => {
  await page.goto('/meetings/meeting-1')
  const sample = page.locator('article img[src="/demo-media/portraits/profile-01.webp"]')
  await expect(sample).toBeVisible()
  await expect.poll(() => sample.evaluate(img => img.naturalWidth)).toBeGreaterThan(0)
  await expect(page.getByText('모임 호스트 · AI 예시 사진')).toBeVisible()
  // A seed account may also sign in. Its own profile never pretends this
  // illustration is an upload, and removing a chosen avatar suppresses the illustration.
  await page.evaluate(() => localStorage.setItem('ieum.mock.currentUserId', 'user-jiwoo'))
  await page.goto('/profile')
  await expect(page.getByLabel('기본 프로필 아이콘')).toBeVisible()
  await photoInput(page).setInputFiles(await syntheticPng(page, '#c86432'))
  await page.getByRole('button', { name: '프로필 사진 저장' }).click()
  await expect(page.getByAltText('공개 프로필 사진')).toBeVisible()
  await page.getByRole('button', { name: '사진 삭제', exact: true }).click()
  await page.getByRole('button', { name: '사진 삭제 확인' }).click()
  await expect(page.getByLabel('기본 프로필 아이콘')).toBeVisible()
  await page.goto('/meetings/meeting-1')
  await expect(page.getByText('모임 호스트', { exact: true })).toBeVisible()
  await expect(sample).toHaveCount(0)
})
