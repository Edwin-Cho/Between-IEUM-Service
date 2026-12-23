// The release build, made the way the real site is, in two separate browsers on Supabase on this computer. Login, emails, live chat and the database are the real programs.
//   IEUM_PLAYWRIGHT=<folder containing playwright> node --test ieum-review/tests/integration/journey.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { button, DESKTOP, done, go, open, PHONE } from '../helpers.mjs'
import { address, mail, settings, skip } from './inbox.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url)), title = 'h1:not(.visually-hidden)'
let folder, site, home
before(async () => {
  if (skip) return
  folder = await mkdtemp(join(tmpdir(), 'ieum-real-'))
  execFileSync(process.execPath, [fileURLToPath(new URL('../../../node_modules/vite/bin/vite.js', import.meta.url)), 'build', '--config', root + 'release.config.mjs', '--outDir', folder, '--logLevel', 'error'],
    { env: { ...process.env, VITE_DATA_SOURCE: 'supabase', VITE_SUPABASE_URL: settings.url, VITE_SUPABASE_ANON_KEY: settings.key, VITE_KAKAO_KEY: '' }, stdio: 'pipe' })
  site = await preview({ root, configFile: false, logLevel: 'error', build: { outDir: folder }, preview: { host: '127.0.0.1', port: 0 } })
  home = site.resolvedUrls.local[0]
})
after(async () => {
  await site?.close()
  if (folder) await rm(folder, { recursive: true, force: true })
})

async function visit(path, size) {
  const page = await open(size, false, home + '#' + path, title)
  page.setDefaultTimeout(8000)
  return page
}
async function fill(page, values) { for (const [name, value] of Object.entries(values)) await page.locator(`main [name=${name}]`).fill(value) }
const submit = page => page.locator('main form button[type=submit]').click()
const heading = (page, name) => page.getByRole('heading', { name, level: 1 }).waitFor()
const refresh = async page => { await page.reload(); await page.locator(title).waitFor() }
async function signUp(page, nickname, password = 'long enough') {
  const email = address()
  await page.getByRole('main').getByRole('link', { name: '로그인' }).click()
  await button(page, '회원가입').click()
  await fill(page, { email, password, nickname })
  for (const name of ['adult', 'terms']) await page.locator(`main [name=${name}]`).check()
  await submit(page)
  await heading(page, '이메일 확인')
  await fill(page, { code: (await mail(email)).code })
  await submit(page)
  return email
}

test('two new people, a phone and a computer: from the email code to a cancelled meal', { skip, timeout: 90_000 }, async () => {
  const name = '전골 모임 ' + Date.now()
  const host = await visit('/create', DESKTOP), guest = await visit('/explore', PHONE)
  await signUp(host, '새이웃')
  await heading(host, '모임 만들기')
  await fill(host, { title: name, area: '서울 망원동', location: '망원역 2번 출구', price: '14000' })
  await submit(host)
  await host.locator('[id^=panel-]').getByText(name).waitFor()

  await refresh(guest)
  await guest.locator('article', { hasText: name }).locator('a').first().click()
  await guest.getByText('서울 망원동 · 망원역 2번 출구').waitFor()
  await signUp(guest, '손님이')
  await button(guest, '참여 신청').click()
  await guest.getByText('호스트의 승인을 기다리고 있어요.').waitFor()

  await refresh(host)
  await host.getByRole('button', { name: /손님이님이 참여를 신청했어요/ }).click()
  await button(host, '승인').click()
  await host.getByText('손님이 · 참여 확정').waitFor()
  await host.getByRole('link', { name: /채팅방 열기/ }).click()

  await refresh(guest)
  await go(guest, '/matches')
  await guest.getByRole('button', { name: /참여가 확정됐어요/ }).waitFor()
  await guest.getByRole('link', { name: /채팅방 열기/ }).click()
  await new Promise(resolve => setTimeout(resolve, 2500)) // The database side of a new subscription starts a moment later.
  await guest.getByLabel('메시지 입력').fill('곧 도착해요')
  await button(guest, '보내기').click()
  await host.getByRole('log').getByText('곧 도착해요').waitFor() // without reloading
  await host.getByLabel('메시지 입력').fill('네, 기다릴게요')
  await button(host, '보내기').click()
  await guest.getByRole('log').getByText('네, 기다릴게요').waitFor()
  assert.equal(await guest.getByRole('log').getByText('곧 도착해요').count(), 1, 'the own message appears once')

  await go(host, '/matches')
  await button(host, '모임 취소').click()
  await fill(host, { reason: '식당이 쉬는 날이에요' })
  await button(host, '모임 취소하기').click()
  await host.getByText('1명에게 알렸어요').waitFor()
  await refresh(guest)
  await go(guest, '/matches')
  await guest.getByText('취소 이유 · 식당이 쉬는 날이에요').waitFor()
  await done(host); await done(guest)
})

test('everything else between two people: second device, withdrawing, declining, changing, removing, blocking, reporting and leaving', { skip, timeout: 120_000 }, async () => {
  const title = '저녁 모임 ' + Date.now(), secret = 'long enough'
  const host = await visit('/create', DESKTOP), guest = await visit('/explore', PHONE)
  await signUp(host, '주인장')
  await heading(host, '모임 만들기')
  await fill(host, { title, area: '서울 망원동', location: '망원역 1번 출구', price: '12000' })
  await submit(host)
  await host.locator('[id^=panel-]').getByText(title).waitFor()
  const id = await host.locator('[data-meeting]').getAttribute('data-meeting')
  await go(guest, '/profile')
  const email = await signUp(guest, '길손님')
  await guest.locator('header').getByRole('link', { name: '길손님 · 내 프로필' }).waitFor()

  const meal = () => go(guest, '/meetings/' + id), mine = page => go(page, '/matches?selected=' + id)
  const news = (page, text) => page.getByRole('button', { name: text }).first().waitFor()
  const join = async () => { await refresh(guest); await meal(); await guest.getByRole('button', { name: /^(참여 신청|다시 신청)$/ }).click(); await guest.getByText('호스트의 승인을 기다리고 있어요.').waitFor() }
  const answer = async () => { await refresh(host); await mine(host); await host.getByText('길손님님의 참여 신청').waitFor() }

  // A bookmark follows the person to another device.
  await meal()
  await button(guest, title + ' 저장').click()
  await button(guest, title + ' 저장 해제').waitFor()
  const tablet = await visit('/saved', { width: 820, height: 1180 })
  await go(tablet, '/login')
  await fill(tablet, { email, password: secret })
  await submit(tablet)
  await tablet.locator('header').getByRole('link', { name: '길손님 · 내 프로필' }).waitFor()
  await go(tablet, '/saved')
  await tablet.getByRole('main').getByText(title).first().waitFor()

  // Withdrawn, then declined, then approved.
  await join()
  await button(guest, '참여 취소').click(); await button(guest, '취소 확인').click()
  await button(guest, '참여 신청').waitFor()
  await join(); await answer()
  await button(host, '거절').click(); await button(host, '거절 확인').click()
  await host.getByText('길손님 · 신청 거절').waitFor()
  await refresh(guest); await go(guest, '/matches'); await news(guest, /호스트가 신청을 거절했어요/)
  await join(); await answer()
  await button(host, '승인').click()
  await host.getByText('길손님 · 참여 확정').waitFor()

  // The host changes the place and the price. The guest sees both, before and after.
  await go(host, '/create?edit=' + id)
  await heading(host, '모임 수정')
  await fill(host, { location: '망원시장 입구', price: '15000' })
  await submit(host)
  await host.getByText('참여자 1명에게 알렸어요').waitFor()
  await refresh(guest); await go(guest, '/matches'); await news(guest, /장소, 비용 정보가 바뀌었어요/)
  await guest.locator('[data-meeting]').getByText('망원역 1번 출구').waitFor()

  // A message is reported, and the host is blocked. Their meal leaves the lists, on the other device too.
  await go(host, '/chat/' + id); await host.getByLabel('메시지 입력').fill('늦으면 안 돼요'); await button(host, '보내기').click(); await host.getByRole('log').getByText('늦으면 안 돼요').waitFor()
  await refresh(guest); await go(guest, '/chat/' + id)
  await button(guest, '주인장님의 메시지 신고·차단').last().click()
  const dialog = guest.locator('dialog[open]')
  await button(dialog, '신고하기').click(); await dialog.getByLabel('괴롭힘이나 불쾌한 말').check(); await button(dialog, '신고 보내기').click()
  await dialog.getByText('운영자가 확인할게요.').waitFor()
  await button(dialog, '차단하기').click(); await button(dialog, '차단하기').click()
  await guest.getByRole('status').getByText('주인장님을 차단했어요.').waitFor()
  await refresh(tablet); await go(tablet, '/profile'); await button(tablet, '주인장님 차단 풀기').click()
  await tablet.getByRole('status').getByText('주인장님 차단을 풀었어요.').waitFor()

  // Removed, and back again. Then the host leaves IEUM.
  await refresh(host); await mine(host)
  await button(host, '길손님님 내보내기').click(); await button(host, '내보내기 확인').click()
  await host.getByText('길손님 · 내보냄').waitFor()
  await refresh(guest); await go(guest, '/matches'); await news(guest, /호스트가 참여를 해제했어요/)
  await join(); await answer(); await button(host, '승인').click(); await host.getByText('길손님 · 참여 확정').waitFor()
  await go(host, '/profile'); await button(host, '계정 삭제').click()
  await fill(host, { password: secret }); await button(host, '삭제하기').click()
  await host.getByText('계정을 삭제했어요.').waitFor()
  await host.locator('header').getByRole('link', { name: '로그인' }).waitFor()
  await refresh(guest); await go(guest, '/matches'); await news(guest, /모임이 취소됐어요. 호스트가 이음을 떠났어요/)
  await go(guest, '/chat/' + id)
  assert.equal(await guest.getByRole('log').getByText('늦으면 안 돼요').count(), 0, 'the words of someone who left are gone')
  // Signing out of a login that no longer exists is refused, as it should be.
  assert.match(host.problems.splice(0).join(), /^[^,]*403[^,]*$/)
  for (const page of [host, guest, tablet]) await done(page)
})

test('a forgotten password on the screen', { skip, timeout: 60_000 }, async () => {
  const page = await visit('/create', PHONE), email = await signUp(page, '잊은이')
  await heading(page, '모임 만들기')
  await go(page, '/profile')
  await button(page, '로그아웃').click()
  await page.locator('header').getByRole('link', { name: '로그인' }).click()
  await button(page, '비밀번호를 잊었어요').click()
  await fill(page, { email })
  await submit(page)
  await heading(page, '새 비밀번호')
  await fill(page, { code: (await mail(email, 2)).code, password: 'something new' })
  await submit(page)
  await page.locator('header').getByRole('link', { name: '로그인' }).waitFor({ state: 'detached' })
  await refresh(page)
  assert.equal(await page.locator('header').getByRole('link', { name: '로그인' }).count(), 0, 'still signed in after reloading')
  await done(page)
})
