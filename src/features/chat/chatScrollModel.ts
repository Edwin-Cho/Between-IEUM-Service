import type { Message } from '../../types/domain'

export const CHAT_BOTTOM_THRESHOLD = 32

export function isChatAtBottom({ scrollHeight, scrollTop, clientHeight }: {
  scrollHeight: number
  scrollTop: number
  clientHeight: number
}): boolean {
  return scrollHeight - scrollTop - clientHeight <= CHAT_BOTTOM_THRESHOLD
}

/** Initial history is not new; IDs (not sender/time) distinguish later additions. */
export function chatMessageDelta(previousIds: ReadonlySet<string> | null, messages: readonly Message[]) {
  return {
    initial: previousIds === null,
    ids: new Set(messages.map((message) => message.id)),
    added: previousIds === null ? [] : messages.filter((message) => !previousIds.has(message.id)),
  }
}

export interface ChatReadAnchor {
  id: string
  offset: number
}

export function captureChatReadAnchor(log: HTMLElement): ChatReadAnchor | null {
  const top = log.getBoundingClientRect().top
  const rows = log.querySelectorAll<HTMLElement>('[data-chat-message-id]')
  // Rows are vertically ordered; binary-search the first visible row instead
  // of measuring the complete conversation on every scroll event.
  let low = 0
  let high = rows.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (rows[middle].getBoundingClientRect().bottom > top + 1) high = middle
    else low = middle + 1
  }
  const row = rows[low]
  if (!row?.dataset.chatMessageId) return null
  return { id: row.dataset.chatMessageId, offset: row.getBoundingClientRect().top - top }
}

/** Preserve the first visible message, including when an earlier event arrives. */
export function restoreChatReadAnchor(log: HTMLElement, anchor: ChatReadAnchor | null): void {
  if (!anchor) return
  const row = Array.from(log.querySelectorAll<HTMLElement>('[data-chat-message-id]'))
    .find((candidate) => candidate.dataset.chatMessageId === anchor.id)
  if (row) {
    const offset = row.getBoundingClientRect().top - log.getBoundingClientRect().top
    log.scrollTop += offset - anchor.offset
  }
}
