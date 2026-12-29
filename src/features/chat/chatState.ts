import type { ChatConnectionStatus } from '../../services/types'
import type { Message } from '../../types/domain'

export type ChatLoadState = 'loading' | 'ready' | 'error'

export interface ChatScope {
  meetingId: string
  userId: string
}

export interface ChatState {
  /** 객체 단위의 식별자 — 같은 방에 다시 들어와도 이전 비동기 요청과 분리 */
  scope: ChatScope
  messages: Message[]
  loadState: ChatLoadState
  loadError: string
  connection: ChatConnectionStatus
  attempt: number
  nicknames: Record<string, string>
  /** Initial/reattachment snapshot is complete; never animate that snapshot. */
  motionReady: boolean
  accessDenied: boolean
  /** IDs inserted by an actual live/send update, bounded to keep presentation state small. */
  entryMessageIds: string[]
}

export function createChatState(meetingId: string, userId: string): ChatState {
  return {
    scope: { meetingId, userId },
    messages: [],
    loadState: 'loading',
    loadError: '',
    connection: 'connecting',
    attempt: 0,
    nicknames: {},
    motionReady: false,
    accessDenied: false,
    entryMessageIds: [],
  }
}

export function updateChatState(
  state: ChatState,
  scope: ChatScope,
  update: (state: ChatState) => ChatState,
): ChatState {
  return state.scope === scope ? update(state) : state
}

/** 다른 방의 메시지는 무시하고, id로 중복을 제거해 작성 시각 순으로 정렬합니다. */
export function mergeMessages(current: Message[], incoming: Message[], meetingId: string): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]))
  let changed = false
  for (const message of incoming) {
    if (message.meetingId === meetingId && !byId.has(message.id)) {
      byId.set(message.id, message)
      changed = true
    }
  }
  if (!changed) return current
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

/** History is authoritative catch-up, not an entry animation. A duplicate live
 * event / send response never creates a second bubble or restarts motion. */
export function ingestChatMessages(
  state: ChatState,
  incoming: Message[],
  source: 'history' | 'live' | 'send',
): ChatState {
  if (state.accessDenied && source !== 'history') return state
  const messages = mergeMessages(state.messages, incoming, state.scope.meetingId)
  if (source === 'history') {
    return messages === state.messages && state.motionReady && !state.accessDenied
      ? state
      : { ...state, messages, motionReady: true, accessDenied: false }
  }
  if (messages === state.messages) return state
  const animate = state.loadState === 'ready'
    && (source === 'send' || (state.motionReady && state.connection === 'live'))
  if (!animate) return { ...state, messages }

  const oldIds = new Set(state.messages.map((message) => message.id))
  const added = messages.filter((message) => !oldIds.has(message.id)).map((message) => message.id)
  return {
    ...state,
    messages,
    entryMessageIds: [...state.entryMessageIds, ...added].slice(-48),
  }
}

/** Permission failures hide cached conversation; transient refresh failures keep
 * the last accessible snapshot, visibly marked stale. Never present it as fresh. */
export function failChatHistory(state: ChatState, message: string): ChatState {
  const denied = /권한|확정된 참여자만|로그인|permission denied|unauthorized|forbidden|not authorized|jwt/i.test(message)
  const base = { ...state, loadError: message, motionReady: false, entryMessageIds: [] }
  if (denied) {
    return { ...base, messages: [], nicknames: {}, loadState: 'error', accessDenied: true }
  }
  return { ...base, loadState: state.loadState === 'ready' ? 'ready' : 'error' }
}
