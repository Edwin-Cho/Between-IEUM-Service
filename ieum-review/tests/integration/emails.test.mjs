// Real sign-up and password codes: Supabase on this computer sends them, its test inbox receives them.
//   node --test ieum-review/tests/integration/emails.test.mjs
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
import { createServer } from 'vite'
import { address, mail, mails, settings, skip } from './inbox.mjs'

let vite, make
before(async () => {
  if (skip) return
  vite = await createServer({ root: fileURLToPath(new URL('../../..', import.meta.url)), configFile: false, appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } })
  const load = path => vite.ssrLoadModule(fileURLToPath(new URL('../../../' + path, import.meta.url)))
  const [{ createSupabaseRepositories }, { createServerStore }, { createSupabaseExtras }] = await Promise.all(
    ['src/services/supabase/supabaseRepositories.ts', 'ieum-review/server.ts', 'ieum-review/supabase.ts'].map(load))
  make = () => {
    const client = createClient(settings.url, settings.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    const store = createServerStore(createSupabaseRepositories(client), createSupabaseExtras(client))
    return { client, store, account: store.account }
  }
})
after(() => vite?.close())

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const user = async ({ client }) => (await client.auth.getUser()).data.user?.email ?? null
async function join(password = 'first password') {
  const to = address(), device = make()
  assert.equal(await device.account.signUp(to, password, '새이웃'), false, 'a code is needed first')
  return { to, device, ...await mail(to) }
}

test('a new account needs the code from the email', { skip }, async () => {
  const { to, device, subject, html, code } = await join()
  assert.equal(subject, '이음 가입 코드')
  assert.match(code, /^\d{6}$/)
  assert.doesNotMatch(html, /href=/, 'no link that a mail scanner could open')
  await assert.rejects(device.account.signIn(to, 'first password'), /^Error: 이메일 인증/)
  await assert.rejects(device.account.confirm(to, code === '111111' ? '222222' : '111111'), /코드가 맞지 않거나/)
  assert.equal(await user(device), null)
  await device.account.confirm(to, code)
  assert.equal(await user(device), to)
  const { data } = await device.client.from('profiles').select('nickname').single()
  assert.equal(data.nickname, '새이웃')
  await assert.rejects(make().account.confirm(to, code), /코드가 맞지 않거나/, 'a code works once')
})

test('a new code replaces the old one', { skip }, async () => {
  const { to, device, code: old } = await join()
  await pause(1100)
  await device.account.resend(to)
  const { code } = await mail(to, 2)
  if (code !== old) await assert.rejects(device.account.confirm(to, old), /코드가 맞지 않거나/)
  await device.account.confirm(to, code)
  assert.equal(await user(device), to)
  await assert.rejects(device.account.resend(to), /1분에 한 번/)
})

test('nobody can find out whether an address has an account', { skip }, async () => {
  const { to, device, code } = await join()
  await device.account.confirm(to, code)
  const stranger = make(), unknown = address()
  assert.equal(await stranger.account.signUp(to, 'another password', '낯선이'), false, 'the same answer as for a new address')
  await stranger.account.requestReset(unknown)
  await stranger.account.resend(address())
  await pause(1500)
  assert.equal((await mails(unknown)).length, 0)
  assert.ok((await mails(to)).every(m => m.Subject === '이음 가입 코드'))
  assert.equal(await user(stranger), null)
  await make().account.signIn(to, 'first password') // The second sign-up did not change the password.
})

test('a forgotten password: the code, a refused password, the new one, and other devices signed out', { skip }, async () => {
  const { to, device, code: first } = await join()
  await device.account.confirm(to, first)
  const phone = make()
  await pause(1100)
  await phone.account.requestReset(to)
  const { subject, code } = await mail(to, 2)
  assert.equal(subject, '이음 비밀번호 재설정 코드')
  await assert.rejects(phone.account.resetPassword(to, code, 'first password'), /지금과 다른 비밀번호/)
  await phone.account.resetPassword(to, code, 'second password') // The same code, because only the password was refused.
  assert.equal(await user(phone), to)
  assert.equal(await user(device), null, 'the other device is signed out')
  await assert.rejects(make().account.signIn(to, 'first password'))
  await make().account.signIn(to, 'second password')
})
