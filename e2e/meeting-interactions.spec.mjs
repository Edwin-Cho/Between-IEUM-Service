import { test, expect } from '@playwright/test'

async function signIn(page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
}

test('meeting form progress and modal save failure are truthful and preserve input', async ({ page }) => {
  await signIn(page)
  await page.goto('/meetings/new')
  await expect(page.getByText('1/3 입력 항목 확인')).toBeVisible()
  await page.locator('#meeting-title').fill('검증용 작성 초안')
  await page.locator('#meeting-menu').selectOption('전골')
  await expect(page.getByText('2/3 입력 항목 확인')).toBeVisible()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function(key, value) {
      if (this === sessionStorage && key.startsWith('ieum.draft.')) throw new Error('test quota')
      return original.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: '취소', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: '초안 유지하고 나가기' }).click()
  await expect(dialog.getByRole('alert')).toContainText('초안을 저장할 수 없어요')
  await dialog.getByRole('button', { name: '계속 작성' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('#meeting-title')).toHaveValue('검증용 작성 초안')
})

test('detail request and cancellation update only after the mock repository confirms them', async ({ page }) => {
  await signIn(page)
  await page.goto('/meetings/meeting-1')
  await page.getByRole('button', { name: '참여 신청', exact: true }).click()
  await expect(page.getByText('참여를 신청했어요. 호스트 승인을 기다려 주세요.')).toBeVisible()
  await expect(page.getByText('승인 대기', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '신청 취소', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: '신청 취소', exact: true }).click()
  await expect(page.getByText('신청을 취소했어요.', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '참여 신청', exact: true })).toBeEnabled()
  const actual = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).participants.find(p => p.meetingId === 'meeting-1' && p.userId === 'user-demo'))
  expect(actual.status).toBe('CANCELLED')
})

test('host rejection uses real row status and does not leave the rejected row actionable', async ({ page }) => {
  await signIn(page)
  await page.goto('/matches?meeting=meeting-7')
  await expect(page.getByRole('button', { name: '민호님 승인' })).toBeVisible()
  await page.getByRole('button', { name: '민호님 거절' }).click()
  await expect(page.getByText('민호님의 신청을 거절했어요.')).toBeVisible()
  await expect(page.getByRole('button', { name: '민호님 승인' })).toHaveCount(0)
  await expect(page.getByText('아직 신청자가 없어요.')).toBeVisible()
  const status = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).participants.find(p => p.id === 'part-4').status)
  expect(status).toBe('CANCELLED')
})

test('my meetings cancellation failure is visible within native modal and can be retried', async ({ page }) => {
  await signIn(page)
  await page.goto('/matches?meeting=meeting-5')
  await expect(page.getByRole('button', { name: '신청 취소', exact: true })).toBeVisible()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    window.qaRestoreStorage = () => { Storage.prototype.setItem = original }
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && key === 'ieum.mock.db.v1') throw new Error('격리 저장 실패')
      return original.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: '신청 취소', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '신청 취소', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('격리 저장 실패')
  await page.evaluate(() => window.qaRestoreStorage())
  await dialog.getByRole('button', { name: '신청 취소', exact: true }).click()
  await expect(dialog).toBeHidden()
  const rooms = page.getByRole('region', { name: '내 참여 모임 대화' })
  await expect(rooms.getByRole('button', { name: /성수 오마카세 런치/ })).toHaveCount(0)
  await expect(page).toHaveURL(/\/matches$/)
  await expect(rooms.getByText('참여한 모임 2개 · 내가 만든 모임 1개')).toBeVisible()
  const status = await page.evaluate(() => JSON.parse(localStorage.getItem('ieum.mock.db.v1')).participants.find(p => p.id === 'part-5').status)
  expect(status).toBe('CANCELLED')
})

test('insights keeps last successful timestamp through refresh failure and updates after recovery', async ({ page }) => {
  await page.goto('/insights')
  const time = page.locator('main header time').first()
  await expect(time).toBeVisible()
  const initial = await time.getAttribute('datetime')
  await page.evaluate(() => {
    const original = Storage.prototype.getItem
    window.qaRestoreStorageRead = () => { Storage.prototype.getItem = original }
    Storage.prototype.getItem = function(key) {
      if (this === localStorage && key === 'ieum.mock.db.v1') throw new Error('격리 조회 실패')
      return original.call(this, key)
    }
  })
  await page.getByRole('button', { name: '집계 새로고침', exact: true }).click()
  const refreshError = page.getByRole('alert').filter({ hasText: '이전 조회 결과' })
  await expect(refreshError).toContainText('격리 조회 실패')
  await expect(time).toHaveAttribute('datetime', initial)
  await page.evaluate(() => window.qaRestoreStorageRead())
  await page.getByRole('button', { name: '집계 새로고침', exact: true }).click()
  await expect.poll(() => time.getAttribute('datetime')).not.toEqual(initial)
  await expect(refreshError).toHaveCount(0)
})
