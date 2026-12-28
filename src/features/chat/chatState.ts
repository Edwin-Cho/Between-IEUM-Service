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
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}
