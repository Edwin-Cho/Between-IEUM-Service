// Test page only, never built. It shows the real screens on the server store, with failures a test can switch on.
import { createMockRepositories } from '../../src/mocks/mockRepositories'
import { connect } from '../review'
import { createServerStore } from '../server'

const team = createMockRepositories()
const control = window.control = { team, down: new URLSearchParams(location.search).has('down'), link: null }
const list = () => control.down ? Promise.reject(Error('모임 목록을 불러오지 못했어요.')) : team.meetings.list()
const subscribe = (id, onMessage, onStatus) => {
  control.link = onStatus
  return team.chat.subscribe(id, onMessage, onStatus)
}
await team.auth.signInDemo()
connect(createServerStore({ ...team, meetings: { ...team.meetings, list }, chat: { ...team.chat, subscribe } }))
await import('../main')
