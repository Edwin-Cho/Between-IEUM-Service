// Login, sign-up and password reset, on the real screens with pretend accounts. No mail is sent.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { button, done, focused, go, open, until, url } from './helpers.mjs'
import { serve } from './serve.mjs'

const address = await serve('account') + '?accounts'
const start = (path = '/', clock = false) => open(undefined, clock, address + '#' + path, 'main h1:not(.visually-hidden)')
const heading = (page, name) => page.getByRole('heading', { name, level: 1, exact: true }).waitFor()
const calls = page => page.evaluate(() => window.control.calls)
const alert = page => page.getByRole('main').getByRole('alert')
const send = page => page.locator('main form button[type=submit]')
const signedIn = page => page.locator('header').getByRole('link', { name: / · 내 프로필$/ }).waitFor()
const hasFocus = (page, name) => until(page, n => document.activeElement?.getAttribute('name') === n, name)
async function fill(page, values) {
  for (const [name, value] of Object.entries(values)) await page.locator(`main [name=${name}]`).fill(value)
}
async function toReset(page) {
  await button(page, '비밀번호를 잊었어요').click()
  await hasFocus(page, 'email')
  await fill(page, { email: 'me@example.com' })
  await send(page).click()
  await heading(page, '새 비밀번호')
}

describe('accounts', { concurrency: 4 }, () => {
  test('a guest who wants to join logs in and comes back to that meal, without a request being sent', async () => {
    const page = await start('/explore')
    await page.locator('article a').first().click()
    await page.getByRole('main').getByRole('link', { name: '로그인' }).waitFor()
    const meal = await page.evaluate(() => location.hash)
    await page.getByRole('main').getByRole('link', { name: '로그인' }).click()
    await heading(page, '로그인')
    await fill(page, { email: 'me@example.com', password: 'password1' })
    await page.keyboard.press('Enter')
    await signedIn(page)
    await until(page, hash => location.hash === hash, meal)
    await focused(page)
    assert.deepEqual(await calls(page), [['signIn', 'me@example.com', 'password1']])
    // The login page is gone from the history: Back leads to the list.
    await page.locator('#back').click()
    await heading(page, '모임 찾기')
    await done(page)
  })

  test('a wrong password is explained, and only the password has to be typed again', async () => {
    const page = await start('/login')
    await fill(page, { email: 'me@example.com', password: 'guess' })
    await send(page).click()
    await alert(page).getByText('이메일 또는 비밀번호가 올바르지 않아요.').waitFor()
    await hasFocus(page, 'password')
    assert.equal(await page.locator('main [name=password]').inputValue(), '')
    assert.equal(await page.locator('main [name=email]').inputValue(), 'me@example.com')
    await done(page)
  })

  test('sign-up asks for the code from the mail, and a wrong code can be corrected', async () => {
    const page = await start('/profile')
    await page.getByRole('main').getByRole('link', { name: '로그인' }).click()
    await button(page, '회원가입').click()
    await fill(page, { email: 'new@example.com', password: 'short', nickname: '새이웃' })
    await send(page).click()
    await hasFocus(page, 'password')
    assert.deepEqual(await calls(page), [])
    await fill(page, { password: 'long enough' })
    await send(page).click()
    await heading(page, '이메일 확인')
    await page.getByRole('status').getByText('new@example.com로 코드를 보냈어요').waitFor()
    await hasFocus(page, 'code')
    await fill(page, { code: '000000' })
    await send(page).click()
    await alert(page).getByText('코드가 맞지 않거나 만료됐어요.').waitFor()
    await fill(page, { code: '123456' })
    await send(page).click()
    await signedIn(page)
    await heading(page, '프로필')
    assert.deepEqual((await calls(page)).map(c => c[0]), ['signUp', 'confirm', 'confirm'])
    await done(page)
  })

  test('an account that was never confirmed can finish after a login', async () => {
    const page = await start('/login')
    await fill(page, { email: 'new@example.com', password: 'password1' })
    await send(page).click()
    await heading(page, '이메일 확인')
    await button(page, '코드 다시 받기').click()
    await button(page, '코드 다시 받기 (60초 뒤)').waitFor()
    assert.deepEqual((await calls(page)).at(-1), ['resend', 'new@example.com'])
    await done(page)
  })

  test('a reset answers the same for every address, and stays open until the new password is accepted', async () => {
    const page = await start('/login')
    await toReset(page)
    await page.getByRole('status').getByText('가입된 주소라면 메일을 보냈어요.').waitFor()
    await fill(page, { code: '123456', password: 'password' })
    await send(page).click()
    await alert(page).getByText('추측하기 어려운').waitFor()
    await heading(page, '새 비밀번호')
    assert.equal(await page.locator('main [name=code]').inputValue(), '123456')
    await fill(page, { password: 'much better' })
    await send(page).click()
    await signedIn(page)
    await heading(page, '동네에서 함께 먹어요')
    await done(page)
  })

  test('a new code can be asked for after a minute', async () => {
    const page = await start('/login', true)
    await toReset(page)
    const again = page.getByRole('button', { name: /^코드 다시 받기/ })
    assert.ok(await again.isDisabled())
    for (let i = 0; i < 61; i++) await page.clock.runFor(1000)
    await button(page, '코드 다시 받기').click()
    await until(page, () => window.control.calls.length === 2)
    await until(page, () => /초 뒤/.test(document.querySelector('main').innerText))
    await done(page)
  })

  test('two quick taps send one request', async () => {
    const page = await start('/login')
    await page.evaluate(() => { window.control.wait = new Promise(resolve => { window.control.answer = resolve }) })
    await fill(page, { email: 'me@example.com', password: 'password1' })
    await send(page).dblclick()
    await page.keyboard.press('Enter')
    await page.evaluate(() => window.control.answer())
    await signedIn(page)
    assert.equal((await calls(page)).length, 1)
    await done(page)
  })

  test('a lost connection keeps everything that was typed', async () => {
    const page = await start('/login')
    await button(page, '회원가입').click()
    await fill(page, { email: 'new@example.com', password: 'long enough', nickname: '새이웃' })
    await page.evaluate(() => { window.control.fail = '인터넷 연결을 확인하고 다시 시도해 주세요.' })
    await send(page).click()
    await alert(page).getByText('인터넷 연결을 확인').waitFor()
    assert.equal(await page.locator('main [name=password]').inputValue(), 'long enough')
    assert.equal(await page.locator('main [name=nickname]').inputValue(), '새이웃')
    await done(page)
  })

  test('the password can be shown, and never reaches the address or the browser storage', async () => {
    const page = await start('/login')
    await fill(page, { email: 'me@example.com', password: 'password1' })
    await button(page, '비밀번호 보기').click()
    assert.equal(await page.locator('main [name=password]').getAttribute('type'), 'text')
    await send(page).click()
    await signedIn(page)
    assert.ok(!(await page.evaluate(() => location.href + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).includes('password1'))
    await done(page)
  })

  test('someone who is logged in does not see the login page, and can log out from the profile', async () => {
    const page = await start('/login')
    await fill(page, { email: 'me@example.com', password: 'password1' })
    await send(page).click()
    await signedIn(page)
    await go(page, '/login')
    await until(page, () => location.hash === '#/')
    await page.locator('header').getByRole('link', { name: / · 내 프로필$/ }).click()
    await page.getByRole('button', { name: '로그아웃' }).click()
    await page.locator('header').getByRole('link', { name: '로그인' }).waitFor()
    assert.equal(await page.getByRole('main').getByRole('alert').count(), 0)
    assert.equal(await page.getByText('체험').count(), 0)
    await done(page)
  })

  test('the demo has no login page and still offers the pretend people', async () => {
    const page = await open(undefined, false, url + '#/login', 'main h2')
    await page.getByRole('heading', { name: '페이지를 찾을 수 없어요' }).waitFor()
    await page.locator('header').getByRole('button', { name: /계정 전환/ }).waitFor()
    await done(page)
  })
})
