// Test page only, never built. It shows the real screens on the server store, with failures a test can switch on.
//   ?down      the meal list fails        ?accounts   starts as a guest, with pretend accounts
//   ?unagreed  with accounts, the person has not agreed to the terms yet
//   ?maps      with accounts, the real map page on whatever answers as Kakao (see kakao.js)
import { createMockRepositories } from '../../src/mocks/mockRepositories'
import { createKakaoMaps } from '../kakao'
import { connect } from '../review'
import { basic, createServerStore } from '../server'

const query = new URLSearchParams(location.search)
const team = createMockRepositories()
/** `fail` makes the next account call fail with that text. `calls` lists what the screens asked for, `wait` holds the answers back. */
const control = window.control = { team, down: query.has('down'), link: null, fail: '', calls: [], wait: null, agreed: !query.has('unagreed'), asked: [], news: 0 }
const list = () => control.down ? Promise.reject(Error('모임 목록을 불러오지 못했어요.')) : team.meetings.list()
const subscribe = (id, onMessage, onStatus) => {
  control.link = onStatus
  return team.chat.subscribe(id, onMessage, onStatus)
}
const parts = { ...team, meetings: { ...team.meetings, list }, chat: { ...team.chat, subscribe } }

// Pretend accounts. The only account is me@example.com with "password1", and the only code is 123456, once.
let used = false
async function call(name, ...values) {
  control.calls.push([name, ...values])
  await control.wait
  const text = control.fail
  control.fail = ''
  if (text) throw Error(text)
}
function useCode(code) {
  if (code !== '123456' || used) throw Error('코드가 맞지 않거나 만료됐어요. 새 코드를 받아 주세요.')
  used = true
}
let recovering = false
const account = {
  resend: email => call('resend', email),
  requestReset: email => call('requestReset', email),
  async confirm(email, code) {
    await call('confirm', email, code)
    useCode(code)
    await team.auth.signInDemo()
  },
  async resetPassword(email, code, password) {
    await call('resetPassword', email, code, password)
    if (!recovering) {
      useCode(code)
      recovering = true
      await team.auth.signInDemo() // As in Supabase, the code itself signs in.
    }
    if (password === 'password') throw Error('더 길고 추측하기 어려운 비밀번호를 적어 주세요.')
  },
  agreed: async () => control.agreed,
  async agree() {
    await call('agree')
    await new Promise(resolve => setTimeout(resolve, 200)) // Slower than the rest of the first load
    control.agreed = true
  },
  async remove(password) {
    await call('remove', password)
    if (password !== 'password1') throw Error('비밀번호가 맞지 않아요.')
    await team.auth.signOut()
  },
}
const help = {
  async list() { await call('list'); return [...control.asked] },
  async send(topic, content) {
    await call('send', topic, content)
    control.asked.unshift({ id: String(control.asked.length), topic, content, createdAt: new Date().toISOString() })
  },
  news: async () => control.news,
}
const auth = {
  ...team.auth,
  async signIn(email, password) {
    await call('signIn', email, password)
    if (email === 'new@example.com') throw Error('이메일 인증을 완료한 뒤 로그인해 주세요.')
    if (email !== 'me@example.com' || password !== 'password1') throw Error('이메일 또는 비밀번호가 올바르지 않아요.')
    return team.auth.signInDemo()
  },
  async signUp(email, password, nickname) {
    await call('signUp', email, password, nickname)
    control.agreed = false
    throw Error('가입 확인 메일을 보냈어요. 메일함에서 인증을 마친 뒤 로그인해 주세요.')
  },
}

if (query.has('accounts')) connect(createServerStore({ ...parts, auth }, { ...basic(team), account, help }), query.has('maps') ? createKakaoMaps('0'.repeat(32)) : undefined)
else {
  await team.auth.signInDemo()
  connect(createServerStore(parts))
}
await import('../main')
