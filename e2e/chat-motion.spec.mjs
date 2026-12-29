import { expect, test } from '@playwright/test'

async function signIn(page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '체험 계정으로 시작하기' }).click()
  await expect(page.getByRole('button', { name: /로그아웃/ })).toBeVisible()
}

const room = '/matches?meeting=meeting-3'
const dbKey = 'ieum.mock.db.v1'

test('new chat message animates in the correct direction, preserves reading position, and does not replay on reload', async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await signIn(page)
  await page.evaluate((key) => {
    const db = JSON.parse(localStorage.getItem(key))
    for (let i = 0; i < 38; i++) db.messages.push({
      id: 'motion-seed-' + i, meetingId: 'meeting-3', senderId: 'user-hyun',
      content: '가상 채팅 내역 ' + i, createdAt: new Date(Date.now() - (38 - i) * 1000).toISOString(),
    })
    localStorage.setItem(key, JSON.stringify(db))
  }, dbKey)
  await page.goto(room)
  const log = page.getByRole('log', { name: '채팅 메시지' })
  await expect(log.getByText('가상 채팅 내역 37', { exact: true })).toBeVisible()
  await expect(log.locator('[data-chat-entry]')).toHaveCount(0)
  await expect(page.getByTestId('chat-incoming-announcement')).toBeEmpty()
  await log.evaluate(el => { el.scrollTop = 0 })
  await expect.poll(() => log.evaluate(el => el.scrollTop)).toBeLessThanOrEqual(2)
  const before = await log.evaluate(el => el.scrollTop)
  const peer = await context.newPage()
  try {
    await peer.goto('/')
    await peer.evaluate((key) => {
      const db = JSON.parse(localStorage.getItem(key))
      // Synthetic fixture for another confirmed participant's committed message.
      // Actual cross-tab storage subscription delivers it to the open chat.
      db.messages.push({
        id: 'motion-incoming-1', meetingId: 'meeting-3', senderId: 'user-hyun',
        content: '가상 새 메시지 하나', createdAt: new Date().toISOString(),
      })
      localStorage.setItem(key, JSON.stringify(db))
    }, dbKey)
  } finally { await peer.close() }
  const incoming = log.locator('[data-chat-message-id="motion-incoming-1"]')
  await expect(incoming).toHaveAttribute('data-chat-entry', 'incoming')
  const incomingAnimation = await incoming.evaluate(el => el.getAnimations({ subtree: true }).some(a => a.effect?.getTiming().duration === 240))
  expect(incomingAnimation).toBe(true)
  // Incoming messages must not jump the person away from past messages.
  expect(Math.abs(await log.evaluate(el => el.scrollTop) - before)).toBeLessThanOrEqual(2)
  const jump = page.getByRole('button', { name: '새 메시지 1개' })
  await expect(jump).toBeVisible()
  await expect(page.getByTestId('chat-incoming-announcement')).toContainText('새 메시지 1개')
  await jump.click()
  await expect.poll(() => log.evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight)).toBeLessThanOrEqual(32)
  await expect(jump).toHaveCount(0)

  const input = page.getByRole('textbox', { name: '메시지' })
  await input.fill('가상 전송 모션 테스트')
  const send = page.getByRole('button', { name: '보내기', exact: true })
  await send.evaluate(button => { button.click(); button.click() })
  const outgoing = log.locator('[data-chat-entry="outgoing"]').filter({ hasText: '가상 전송 모션 테스트' })
  await expect(outgoing).toHaveCount(1)
  const outgoingAnimation = await outgoing.evaluate(el => el.getAnimations({ subtree: true }).some(a => a.effect?.getTiming().duration === 260))
  expect(outgoingAnimation).toBe(true)
  await expect(page.getByTestId('chat-send-status')).toContainText('전송 완료')
  await expect(input).toHaveValue('')
  await page.reload()
  await expect(log.getByText('가상 전송 모션 테스트', { exact: true })).toHaveCount(1)
  await expect(log.locator('[data-chat-entry]')).toHaveCount(0)
  await expect(page.getByTestId('chat-incoming-announcement')).toBeEmpty()
})

test('reduced motion still sends the real message without playing a bubble animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signIn(page)
  await page.goto(room)
  const log = page.getByRole('log', { name: '채팅 메시지' })
  await expect(log.locator('[data-chat-message-id]').first()).toBeVisible()
  await page.getByRole('textbox', { name: '메시지' }).fill('가상 저감 모션')
  await page.getByRole('button', { name: '보내기', exact: true }).click()
  const row = log.locator('[data-chat-entry="outgoing"]').filter({ hasText: '가상 저감 모션' })
  await expect(row).toHaveCount(1)
  expect(await row.evaluate(el => el.getAnimations({ subtree: true }).length)).toBe(0)
  await expect(page.getByTestId('chat-send-status')).toContainText('전송 완료')
})

test('permission-rejected send retains draft and requires checking history, without creating a message', async ({ page }) => {
  await signIn(page)
  await page.goto(room)
  const log = page.getByRole('log', { name: '채팅 메시지' })
  await expect(log.locator('[data-chat-message-id]').first()).toBeVisible()
  await page.evaluate((key) => {
    const db = JSON.parse(localStorage.getItem(key))
    const actor = localStorage.getItem('ieum.mock.currentUserId')
    const row = db.participants.find(p => p.meetingId === 'meeting-3' && p.userId === actor)
    row.status = 'CANCELLED'
    localStorage.setItem(key, JSON.stringify(db))
  }, dbKey)
  const draft = '권한 거부 가상 메시지'
  const input = page.getByRole('textbox', { name: '메시지' })
  await input.fill(draft)
  const send = page.getByRole('button', { name: '보내기', exact: true })
  await send.click()
  await expect(page.getByRole('alert').filter({ hasText: '전송 결과 확인 필요' })).toBeVisible()
  await expect(input).toHaveValue(draft)
  await expect(send).toBeDisabled()
  expect(await page.evaluate(({key, text}) => JSON.parse(localStorage.getItem(key)).messages.some(m => m.content === text), { key: dbKey, text: draft })).toBe(false)
  await page.getByRole('button', { name: '대화 내역 확인' }).click()
  await expect(log.getByText('확정된 참여자만 채팅을 볼 수 있어요.')).toBeVisible()
  await expect(log.locator('[data-chat-message-id]')).toHaveCount(0)
  await expect(page.getByTestId('chat-incoming-announcement')).toBeEmpty()
})
