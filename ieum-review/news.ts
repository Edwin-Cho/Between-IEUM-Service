import type { Meal, Notice, Terms } from './contracts'
import { useReview } from './review'
import { outdated } from './schedule'

export const labels: Record<keyof Terms, string> = { meetAt: '시간', location: '장소', estimatedCost: '비용' }
export const keys = (terms: Partial<Terms>) => Object.keys(terms) as (keyof Terms)[]

function noticeText(n: Notice, meal: Meal, name = '참여자') {
  switch (n.kind) {
    case 'approved': return '참여가 확정됐어요. 이제 채팅할 수 있어요.'
    case 'declined': return '호스트가 신청을 거절했어요.'
    case 'removed': return '호스트가 참여를 해제했어요.'
    case 'left': return name + '님이 참여를 취소했어요. 자리가 다시 열렸어요.'
    case 'cancelled': return '모임이 취소됐어요.' + (meal.cancelReason ? ' ' + meal.cancelReason : '')
    case 'changed': return keys(outdated(n.before ?? {}, meal)).map(key => labels[key]).join(', ') + ' 정보가 바뀌었어요.'
  }
}

export interface News { key: string; meal: Meal; text: string; kind: 'request' | 'chat' | 'notice'; notice?: string }

/** Everything waiting for the viewer: requests to answer first, then results and changes, then unread chat. */
export function useNews(): News[] {
  const { user, meals, requests, notices, person, unread } = useReview()
  const find = (id: string) => meals.find(m => m.id === id)
  const waiting = meals.filter(m => m.hostId === user && m.status !== 'CLOSED').flatMap((meal): News[] => {
    const names = requests.filter(p => p.meetingId === meal.id && p.status === 'PENDING').map(p => person(p.userId)?.nickname + '님')
    return names.length ? [{ key: 'request-' + meal.id, meal, kind: 'request',
      text: names[0] + (names.length > 1 ? ' 외 ' + (names.length - 1) + '명' : '') + '이 참여를 신청했어요.' }] : []
  })
  const results = notices.filter(n => !n.readAt).flatMap((n): News[] => {
    const meal = find(n.meetingId)
    return meal ? [{ key: n.id, meal, kind: 'notice', notice: n.id, text: noticeText(n, meal, person(n.actorId)?.nickname) }] : []
  })
  const talk = meals.filter(unread).map((meal): News => ({ key: 'chat-' + meal.id, meal, kind: 'chat', text: '새 메시지 ' + unread(meal) + '개' }))
  return [...waiting, ...results, ...talk]
}
