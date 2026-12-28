import { useCallback, useEffect, useRef, useState } from 'react'
import { repositories } from '../../services'
import type { ChatConnectionStatus } from '../../services'
import type { Message } from '../../types/domain'
import { errorMessage } from './format'

export type ChatConnection = ChatConnectionStatus
export type ChatLoadState = 'loading' | 'ready' | 'error'

/** id 로 중복을 걸러 합치고 작성 시각 순으로 정렬 */
function mergeMessages(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map(current.map((m) => [m.id, m]))
  let changed = false
  incoming.forEach((m) => {
    if (!byId.has(m.id)) {
      byId.set(m.id, m)
      changed = true
    }
  })
  if (!changed) return current
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

/**
 * 모임 채팅 — 구독(subscribe) 후 목록을 불러와 합칩니다.
 * 재연결은 구독 해제 → 목록 다시 조회 → 재구독이며, 메시지는 id 로 중복 제거됩니다.
 * 연결 상태는 subscribe 의 onStatus 콜백으로만 바뀝니다.
 */
export function useChat(meetingId: string, userId: string) {
  const [messages, setMessages] = useState<Message[]>([])
  const [loadState, setLoadState] = useState<ChatLoadState>('loading')
  const [loadError, setLoadError] = useState('')
  const [connection, setConnection] = useState<ChatConnection>('connecting')
  const [attempt, setAttempt] = useState(0)
  const [nicknames, setNicknames] = useState<Record<string, string>>({})
  const requestedProfiles = useRef(new Set<string>())

  useEffect(() => {
    // active 는 이 구독 회차의 토큰 — 정리(cleanup) 때 먼저 false 로 바꾸므로,
    // 재연결·언마운트 중 우리 unsubscribe 가 보내는 'closed' 등 지난 구독의 콜백은 무시됩니다.
    let active = true
    let unsubscribe: (() => void) | undefined

    try {
      unsubscribe = repositories.chat.subscribe(
        meetingId,
        (message) => {
          if (active) setMessages((prev) => mergeMessages(prev, [message]))
        },
        (status) => {
          if (active) setConnection(status)
        },
      )
    } catch {
      // 구독 자체가 실패하면 상태 콜백이 오지 않으므로 끊김으로 표시
      queueMicrotask(() => {
        if (active) setConnection('closed')
      })
    }

    void (async () => {
      try {
        const list = await repositories.chat.listMessages(meetingId)
        if (!active) return
        setMessages((prev) => mergeMessages(prev, list))
        setLoadState('ready')
      } catch (error) {
        if (!active) return
        setLoadError(errorMessage(error, '메시지를 불러오지 못했어요.'))
        setLoadState('error')
      }
    })()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [meetingId, attempt])

  // 보낸 사람 닉네임 (처음 보는 사람만 조회)
  useEffect(() => {
    const missing = Array.from(new Set(messages.map((m) => m.senderId))).filter(
      (id) => id !== userId && !requestedProfiles.current.has(id),
    )
    if (missing.length === 0) return
    missing.forEach((id) => requestedProfiles.current.add(id))
    void Promise.all(
      missing.map((id) =>
        repositories.auth
          .getProfile(id)
          .then((profile) => [id, profile?.nickname ?? '참여자'] as const)
          .catch(() => [id, '참여자'] as const),
      ),
    ).then((entries) => setNicknames((prev) => ({ ...prev, ...Object.fromEntries(entries) })))
  }, [messages, userId])

  const reconnect = useCallback(() => {
    setConnection('connecting')
    setLoadState((state) => (state === 'error' ? 'loading' : state))
    setAttempt((n) => n + 1)
  }, [])

  /** 성공하면 메시지를 반영하고 chat_message_sent 를 한 번 기록 (원문은 기록하지 않음). 실패 시 throw */
  const send = useCallback(
    async (text: string) => {
      const message = await repositories.chat.sendMessage(meetingId, userId, text)
      setMessages((prev) => mergeMessages(prev, [message]))
      void repositories.analytics.track(
        'chat_message_sent',
        { meetingId, messageLength: message.content.length },
        userId,
      )
      return message
    },
    [meetingId, userId],
  )

  return { messages, loadState, loadError, connection, nicknames, reconnect, send }
}
