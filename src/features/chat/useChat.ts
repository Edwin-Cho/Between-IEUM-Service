import { useCallback, useEffect, useRef, useState } from 'react'
import { repositories } from '../../services'
import type { ChatConnectionStatus } from '../../services'
import { createChatState, mergeMessages, updateChatState, type ChatScope, type ChatState } from './chatState'
import { errorMessage } from './format'

export type ChatConnection = ChatConnectionStatus
export type { ChatLoadState } from './chatState'

interface ProfileRequests {
  scope: ChatScope
  attempt: number
  requested: Set<string>
}

/**
 * 구독 후 목록을 조회하고 연결 완료 시 다시 조회해 연결 중 누락을 방지합니다.
 * 방 또는 사용자가 바뀌면 상태를 초기화하며 이전 비동기 응답은 새 상태에 반영하지 않습니다.
 */
export function useChat(meetingId: string, userId: string) {
  const [stored, setStored] = useState(() => createChatState(meetingId, userId))
  const state =
    stored.scope.meetingId === meetingId && stored.scope.userId === userId
      ? stored
      : createChatState(meetingId, userId)
  if (state !== stored) setStored(state)

  const { scope, messages, loadState, loadError, connection, attempt, nicknames } = state
  const live = connection === 'live'
  const profileRequests = useRef<ProfileRequests | null>(null)
  const update = useCallback(
    (apply: (previous: ChatState) => ChatState) => {
      setStored((previous) => updateChatState(previous, scope, apply))
    },
    [scope],
  )

  useEffect(() => {
    let active = true
    let unsubscribe: (() => void) | undefined
    let requests = 0

    const updateAttempt = (apply: (previous: ChatState) => ChatState) => {
      if (active) update((previous) => (previous.attempt === attempt ? apply(previous) : previous))
    }

    const refresh = async () => {
      const request = ++requests
      try {
        const list = await repositories.chat.listMessages(scope.meetingId)
        if (request === requests) {
          updateAttempt((previous) => ({
            ...previous,
            messages: mergeMessages(previous.messages, list, scope.meetingId),
            loadState: 'ready',
            loadError: '',
          }))
        }
      } catch (error) {
        if (request === requests) {
          updateAttempt((previous) => ({
            ...previous,
            loadState: 'error',
            loadError: errorMessage(error, '메시지를 불러오지 못했어요.'),
          }))
        }
      }
    }

    try {
      unsubscribe = repositories.chat.subscribe(
        scope.meetingId,
        (message) => updateAttempt((previous) => ({
          ...previous,
          messages: mergeMessages(previous.messages, [message], scope.meetingId),
        })),
        (status) => {
          updateAttempt((previous) => ({ ...previous, connection: status }))
          if (status === 'live' && active) void refresh()
        },
      )
    } catch {
      queueMicrotask(() => updateAttempt((previous) => ({ ...previous, connection: 'closed' })))
    }

    // 동기적으로 연결되는 Mock 구독은 이미 조회를 시작했으므로 중복 조회하지 않음
    if (requests === 0) void refresh()

    return () => {
      active = false
      unsubscribe?.()
    }
  }, [scope, attempt, update])

  // 재연결 시 실패/누락 조회를 다시 시도하고 이전 요청의 응답을 폐기합니다.
  useEffect(() => {
    const requests: ProfileRequests = { scope, attempt, requested: new Set() }
    profileRequests.current = requests
    return () => {
      if (profileRequests.current === requests) profileRequests.current = null
    }
  }, [scope, attempt, live])

  useEffect(() => {
    const requests = profileRequests.current
    if (!requests || requests.scope !== scope || requests.attempt !== attempt) return

    const missing = Array.from(new Set(messages.map((m) => m.senderId))).filter(
      (id) => id !== scope.userId && !requests.requested.has(id),
    )
    if (missing.length === 0) return
    missing.forEach((id) => requests.requested.add(id))

    void repositories.auth.getNicknames(missing).then(
      (names) => {
        if (profileRequests.current !== requests) return
        const found = missing.filter((id) => Object.hasOwn(names, id) && typeof names[id] === 'string')
        for (const id of missing) {
          if (!found.includes(id)) requests.requested.delete(id)
        }
        if (found.length > 0) {
          update((previous) => ({
            ...previous,
            nicknames: { ...previous.nicknames, ...Object.fromEntries(found.map((id) => [id, names[id]])) },
          }))
        }
      },
      () => {
        if (profileRequests.current !== requests) return
        // 실패한 이름은 캐시하지 않고 새 메시지 또는 재연결 시 재조회합니다.
        missing.forEach((id) => requests.requested.delete(id))
      },
    )
  }, [messages, scope, attempt, live, update])

  const reconnect = useCallback(() => {
    update((previous) => ({
      ...previous,
      connection: 'connecting',
      loadState: previous.loadState === 'error' ? 'loading' : previous.loadState,
      loadError: '',
      attempt: previous.attempt + 1,
    }))
  }, [update])

  /** 성공하면 메시지를 반영하고 원문 없이 이벤트를 기록합니다. */
  const send = useCallback(
    async (text: string) => {
      const message = await repositories.chat.sendMessage(scope.meetingId, scope.userId, text)
      update((previous) => ({
        ...previous,
        messages: mergeMessages(previous.messages, [message], scope.meetingId),
      }))
      void repositories.analytics.track(
        'chat_message_sent',
        { meetingId: scope.meetingId, messageLength: message.content.length },
        scope.userId,
      ).catch(() => {})
      return message
    },
    [scope, update],
  )

  return { messages, loadState, loadError, connection, nicknames, reconnect, send }
}
