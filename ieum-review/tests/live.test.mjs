// The live build in two separate browsers, with the proposed database behind it: the whole way from sign-up to cancellation.
// A rehearsal. The database is local, and login, mail and live chat are pretend. The real ones need the Supabase test project.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'
import { testProject } from '../database/build-test-project.mjs'
import { api } from './api.mjs'
import { button, done, go, open, until } from './helpers.mjs'
import { start } from './postgres.mjs'

const kakao = '0123456789abcdef'.repeat(2) // Not a real key
const TERMS = (await readFile(new URL('../terms.ts', import.meta.url), 'utf8')).match(/TERMS = '(.+?)'/)[1]
const root = fileURLToPath(new URL('..', import.meta.url)), title = 'h1:not(.visually-hidden)'
let d, web, server, folder, site, address
const rooms = new Set()

before(async () => {
  d = await start({ empty: true, open: false })
  await d.migrate(await testProject('rehearsal'))
  // Everyone but person2 has agreed to the terms already.
  await d.admin(`insert into agreements (user_id, version) select id, '${TERMS}' from auth.users where email <> 'person2@ieum-test.invalid'`)
  web = api(d)
  server = createServer(async (request, response) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (request.method === 'OPTIONS') return response.writeHead(204, headers).end()
    let body = ''
    for await (const chunk of request) body += chunk
    const answer = await web.fetch('http://local' + request.url, { method: request.method, headers: request.headers, body: body || undefined })
    response.writeHead(answer.status, { ...headers, 'content-type': 'application/json' }).end(await answer.text())
    if (request.method === 'POST' && request.url.includes('/messages')) await tellRooms()
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const backend = 'http://127.0.0.1:' + server.address().port
  folder = await mkdtemp(join(tmpdir(), 'ieum-live-'))
  // As its own process, with settings from the environment, the way it is really built.
  execFileSync(process.execPath, [fileURLToPath(new URL('../../node_modules/vite/bin/vite.js', import.meta.url)), 'build', '--config', root + 'live.config.mjs', '--outDir', folder, '--emptyOutDir', '--logLevel', 'error'],
    { env: { ...process.env, IEUM_TEST_ENV: folder + '/none', IEUM_TEST_URL: backend, IEUM_TEST_PUBLIC_KEY: 'sb_publishable_local', IEUM_KAKAO_KEY: kakao }, stdio: 'pipe' })
  assert.match(await readFile(folder + '/index.html', 'utf8'), new RegExp(`connect-src ${backend} ws://`))
  site = await preview({ root, configFile: false, logLevel: 'error', build: { outDir: folder }, preview: { host: '127.0.0.1', port: 0 } })
  address = site.resolvedUrls.local[0]
})
after(async () => {
  await site?.close()
  server?.closeAllConnections()
  server?.close()
  await d?.close()
  if (folder) await rm(folder, { recursive: true, force: true })
})

// Pretend live chat: the messages that arrived, to everyone in the room who may read them.
let sent = 0
async function tellRooms() {
  const rows = await d.admin('select *, row_number() over (order by created_at) as n from messages order by created_at')
  for (const row of rows.filter(r => Number(r.n) > sent)) for (const room of rooms) {
    if (room.topic !== 'realtime:messages:' + row.meeting_id || !(await d.as(room.user, 'select 1 from messages where id = $1', [row.id])).length) continue
    const { n: _, ...record } = row
    room.send([room.join, null, room.topic, 'postgres_changes', { ids: [1], data: { schema: 'public', table: 'messages', type: 'INSERT', commit_timestamp: record.created_at,
      columns: Object.keys(record).map(name => ({ name, type: 'text' })), record, errors: null } }])
  }
  sent = rows.length
}
async function visit(path = '/') {
  const page = await open(undefined, false, 'about:blank', 'html')
  await page.routeWebSocket(/\/realtime\/v1/, socket => {
    socket.onMessage(text => {
      const [join, ref, topic, event, payload] = JSON.parse(text), send = message => socket.send(JSON.stringify(message))
      if (event === 'phx_join') {
        const user = JSON.parse(Buffer.from(payload.access_token.split('.')[1], 'base64url')).sub
        rooms.add({ topic, join, user, send })
        send([join, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: payload.config.postgres_changes.map(change => ({ id: 1, ...change })) } }])
        send([join, null, topic, 'system', { channel: topic, extension: 'postgres_changes', message: 'Subscribed to PostgreSQL', status: 'ok' }])
      } else {
        if (event === 'phx_leave') for (const room of rooms) if (room.join === join) rooms.delete(room)
        send([join, ref, topic, 'phx_reply', { status: 'ok', response: {} }])
      }
    })
  })
  await page.goto(address + '#' + path)
  await page.locator(title).waitFor({ timeout: 15000 })
  return page
}
async function fill(page, values) { for (const [name, value] of Object.entries(values)) await page.locator(`main [name=${name}]`).fill(value) }
const submit = page => page.locator('main form button[type=submit]').click()
const agree = async page => { for (const name of ['adult', 'terms']) await page.locator(`main [name=${name}]`).check() }
const heading = (page, name) => page.getByRole('heading', { name, level: 1 }).waitFor()
/** What a minute of waiting does. */
const refresh = async page => { await page.reload(); await page.locator(title).waitFor() }
const panel = page => page.locator('[id^=panel-]').first()

test('two people, two browsers: from sign-up to a cancelled meal', { timeout: 60_000 }, async () => {
  const host = await visit('/create'), guest = await visit('/explore')

  await host.getByRole('main').getByRole('link', { name: '로그인' }).click()
  await button(host, '회원가입').click()
  await fill(host, { email: 'new@synthetic.invalid', password: 'long enough', nickname: '새이웃' })
  await agree(host)
  await submit(host)
  await fill(host, { code: '123456' })
  await submit(host)
  await heading(host, '모임 만들기') // back where they started
  await fill(host, { title: '망원동에서 전골 먹어요', area: '서울 망원동', location: '망원역 2번 출구', price: '14000' })
  await submit(host)
  await panel(host).getByText('망원동에서 전골 먹어요').waitFor()

  await refresh(guest)
  await guest.locator('article a').first().click()
  await guest.getByText('서울 망원동 · 망원역 2번 출구').waitFor()
  await guest.getByRole('main').getByRole('link', { name: '로그인' }).click()
  await fill(guest, { email: 'person2@ieum-test.invalid', password: 'rehearsal' })
  await submit(guest)
  await heading(guest, '계속하기 전에 확인해 주세요') // An account from before these terms
  await agree(guest)
  await submit(guest)
  await button(guest, '참여 신청').click()
  await guest.getByText('호스트의 승인을 기다리고 있어요.').waitFor()

  await refresh(host)
  await host.getByRole('button', { name: /시험2님이 참여를 신청했어요/ }).click()
  await button(host, '승인').click()
  await host.getByText('시험2 · 참여 확정').waitFor()
  await host.getByRole('link', { name: /채팅방 열기/ }).click()

  await refresh(guest)
  await go(guest, '/matches')
  await guest.getByRole('button', { name: /참여가 확정됐어요/ }).waitFor()
  await guest.getByRole('link', { name: /채팅방 열기/ }).click()
  for (let i = 0; i < 50 && rooms.size < 2; i++) await new Promise(resolve => setTimeout(resolve, 100))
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

  await go(guest, '/insights')
  await guest.locator('main').getByText('만든 모임').waitFor()
  assert.deepEqual(await guest.locator('main b').allInnerTexts(), ['1', '1', '1', '1', '2회', '1회', '1회', '2회', '1명'])

  await go(guest, '/profile')
  await guest.getByRole('button', { name: '로그아웃' }).click()
  await guest.locator('header').getByRole('link', { name: '로그인' }).waitFor()
  assert.equal(await guest.getByText('체험').count(), 0)
  await done(host); await done(guest)
})

test('a visitor asks a question and finds the answer in the same browser only', async () => {
  const page = await visit('/help'), other = await visit('/help')
  await page.locator('main [name=topic]').selectOption('account')
  await fill(page, { content: '로그인 코드가 안 와요' })
  await submit(page)
  await page.getByText('답변 기다리는 중').waitFor()
  await d.admin("update inquiries set answer = '스팸함을 확인해 주세요' where content = '로그인 코드가 안 와요'")
  await refresh(page)
  await page.getByText('스팸함을 확인해 주세요').waitFor()
  await refresh(other)
  assert.equal(await other.getByText('로그인 코드가 안 와요').count(), 0)
  await done(page); await done(other)
})

test('blocking holds in the database, and the other person is not told', { timeout: 30_000 }, async () => {
  const [host, guest] = await d.admin(`select id from auth.users where email in ('person3@ieum-test.invalid', 'person4@ieum-test.invalid') order by email`).then(rows => rows.map(r => r.id))
  const id = await d.meeting(host, { title: '저녁 전골' })
  const page = await visit('/meetings/' + id)
  await page.getByRole('main').getByRole('link', { name: '로그인' }).click()
  await fill(page, { email: 'person4@ieum-test.invalid', password: 'rehearsal' })
  await submit(page)
  await button(page, '시험3님 신고·차단').click()
  await button(page, '차단하기').click(); await button(page, '차단하기').click()
  await page.getByText('차단한 시험3님의 모임이에요.').waitFor()
  await assert.rejects(d.apply(guest, id), /지금은 신청할 수 없는/)
  assert.equal((await d.as(host, 'select count(*)::int as n from blocks'))[0].n, 0)
  await go(page, '/profile')
  await button(page, '시험3님 차단 풀기').click()
  await until(page, () => !document.body.innerText.includes('차단한 사람'))
  await d.apply(guest, id)
  await done(page)
})

test('the restaurant map runs under the rules of the live page', { timeout: 30_000 }, async () => {
  const page = await visit(), asked = []
  // Like the real one: a small first part, which gets the rest with the page's own http or https.
  const first = "window.kakao = { maps: { load(ready) { const rest = document.createElement('script'); rest.src = location.protocol + '//t1.kakaocdn.net/kakao.js'; rest.onload = () => kakao.maps.load(ready); document.head.append(rest) } } }"
  await page.route(/kakao(cdn)?\.(com|net)\//, route => {
    asked.push(route.request().url())
    return route.fulfill({ contentType: 'text/javascript', ...asked.length === 1 ? { body: first } : { path: root + 'tests/kakao.js' } })
  })
  await go(page, '/nearby?near=망원동')
  await page.getByText('가까운 식당 15곳').waitFor()
  assert.deepEqual(asked, ['https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=' + kakao, 'https://t1.kakaocdn.net/kakao.js'])
  await page.getByRole('main').getByRole('link', { name: '이 식당에서 모임 만들기' }).click()
  await page.getByRole('main').getByRole('link', { name: '로그인' }).click()
  await fill(page, { email: 'person5@ieum-test.invalid', password: 'rehearsal' })
  await submit(page)
  await fill(page, { title: '지도에서 고른 곳' })
  await submit(page)
  await panel(page).getByText('지도에서 고른 곳').waitFor()
  const [{ location }] = await d.admin("select location from meetings where title = '지도에서 고른 곳'")
  assert.equal(location, '서울 망원동 · 견본식당 1 입구')
  // Any other address stays closed, also with the map.
  assert.equal(await page.evaluate(() => fetch('https://example.invalid/').then(() => 'open', () => 'closed')), 'closed')
  assert.equal(page.problems.length > 0 && page.problems.every(text => text.includes('example.invalid')), true, page.problems.join('\n'))
  await page.context().close()
})

test('Kakao is allowed only in a build with a key', async () => {
  const { default: config } = await import('../live.config.mjs'), html = await readFile(root + 'index.html', 'utf8')
  const rules = key => {
    Object.assign(process.env, { IEUM_TEST_ENV: folder + '/none', IEUM_TEST_URL: 'https://test.invalid', IEUM_TEST_PUBLIC_KEY: 'sb_publishable_local', IEUM_KAKAO_KEY: key })
    return config().plugins.find(p => p.name === 'ieum-live').transformIndexHtml.handler(html).match(/Content-Security-Policy" content="([^"]+)/)[1]
  }
  assert.match(html, /connect-src 'none'/)
  assert.doesNotMatch(html + rules(''), /kakao/)
  const open = rules(kakao).split('; ')
  assert.deepEqual(open.filter(rule => rule.includes('kakao')), ["connect-src https://test.invalid wss://test.invalid https://dapi.kakao.com",
    "script-src 'self' https://dapi.kakao.com https://t1.kakaocdn.net", "img-src 'self' data: https://t1.kakaocdn.net https://mts.kakaocdn.net"])
  assert.throws(() => rules('not a key'), /not a Kakao JavaScript key/)
})

test('the release build follows the settings of the team', { timeout: 60_000 }, async () => {
  const out = await mkdtemp(join(tmpdir(), 'ieum-release-')), backend = 'http://127.0.0.1:' + server.address().port
  const build = env => execFileSync(process.execPath, [fileURLToPath(new URL('../../node_modules/vite/bin/vite.js', import.meta.url)), 'build', '--config', root + 'release.config.mjs', '--outDir', out, '--logLevel', 'error'],
    { env: { ...process.env, VITE_SUPABASE_URL: backend, VITE_SUPABASE_ANON_KEY: 'sb_publishable_local', VITE_KAKAO_KEY: '', ...env }, stdio: 'pipe' })
  const show = async (ready, check) => {
    const run = await preview({ root, configFile: false, logLevel: 'error', build: { outDir: out }, preview: { host: '127.0.0.1', port: 0 } })
    const page = await open(undefined, false, run.resolvedUrls.local[0], ready)
    try { await check(page) } finally { await page.context().close(); await run.close() }
  }
  try {
    // The demo, even when the address of a server is known
    for (const source of ['mock', '']) {
      build({ VITE_DATA_SOURCE: source })
      assert.match(await readFile(out + '/index.html', 'utf8'), /connect-src 'none'/)
      web.calls.length = 0
      await show('h1', page => page.locator('header').getByText('체험 모드').waitFor())
      assert.deepEqual(web.calls, [])
    }
    for (const [env, reason] of [[{ VITE_SUPABASE_ANON_KEY: '' }, /also needs/], [{ VITE_SUPABASE_ANON_KEY: 'sb_secret_local' }, /secret key/], [{ VITE_KAKAO_KEY: 'x' }, /not a Kakao/]])
      assert.throws(() => build({ VITE_DATA_SOURCE: 'supabase', ...env }), error => reason.test(error.stderr))
    // The real app
    build({ VITE_DATA_SOURCE: 'supabase' })
    assert.deepEqual(JSON.parse(await readFile(out + '/staticwebapp.config.json', 'utf8')), JSON.parse(await readFile(root + '../public/staticwebapp.config.json', 'utf8')))
    await d.admin('drop function if exists public.is_ieum_test_project()')
    web.calls.length = 0
    await show(title, async page => {
      assert.equal(web.calls[0], 'POST rpc/get_inquiries')
      assert.doesNotMatch(await page.locator('body').innerText(), /체험 모드/)
      await go(page, '/login')
      await fill(page, { email: 'person5@ieum-test.invalid', password: 'rehearsal' })
      await submit(page)
      await go(page, '/matches')
      await panel(page).getByText('지도에서 고른 곳').waitFor()
    })
    // A database without the proposals: one question, then nothing.
    await d.admin('alter function public.get_inquiries(uuid[]) rename to not_applied')
    web.calls.length = 0
    await show('#root:not(:empty)', page => page.getByText('이음에 연결하지 못했어요.').waitFor())
    assert.deepEqual(web.calls, ['POST rpc/get_inquiries'])
  } finally { await d.admin('alter function if exists public.not_applied(uuid[]) rename to get_inquiries').catch(() => {}); await rm(out, { recursive: true, force: true }) }
})

test('a project without the test mark is refused before anything is read', { timeout: 30_000 }, async () => {
  await d.admin('drop function if exists public.is_ieum_test_project()')
  web.calls.length = 0
  const page = await open(undefined, false, address, '#root:not(:empty)')
  await page.getByText('시험용 프로젝트에 연결하지 못했어요.').waitFor()
  assert.deepEqual(web.calls, ['POST rpc/is_ieum_test_project'])
  await page.context().close()
})
