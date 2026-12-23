import { useSyncExternalStore } from 'react'
import type { AuthRepository, ChatRepository, MeetingRepository } from '../src/services/types'
import type { MeetingDraft, ParticipantStatus, ProfileUpdate } from '../src/types/domain'
import { useMeetingClock } from '../src/features/discovery/useMeetingClock'
import { clearDrafts } from './drafts'
import { fixtures, venues, type Meal, type Snapshot } from './fixtures'

const storeKey = 'ieum.review.tab.v1'
function start(): Snapshot {
  try {
    const source = sessionStorage.getItem(storeKey)
    if (source) {
      const state: Snapshot = JSON.parse(source)
      if ([state.meals, state.profiles, state.requests, state.messages].every(Array.isArray)) return state
    }
  } catch { /* Storage may be unavailable in a private tab. */ }
  return fixtures()
}

// The preview owns only this tab. Bookmarks deliberately live in memory.
let data = { ...start(), saved: [] as string[], memoryOnly: false }
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const snapshot = () => data

function commit(change: Partial<Snapshot>) {
  const { user, meals, requests, profiles, messages } = { ...data, ...change }
  let memoryOnly = false
  try { sessionStorage.setItem(storeKey, JSON.stringify({ user, meals, requests, profiles, messages })) }
  catch { memoryOnly = true }
  // A guest keeps bookmarks when logging in. Any other account change starts empty.
  data = { ...data, ...change, memoryOnly, saved: user === data.user || !data.user ? data.saved : [] }
  listeners.forEach(listener => listener())
}

export function switchUser(user: string) {
  if (!user || data.profiles.some(p => p.id === user)) commit({ user })
}

export function resetDemo() {
  clearDrafts()
  data = { ...data, saved: [] }
  commit({ ...fixtures(), user: data.user })
}

export function bookmark(id: string) {
  const saved = data.saved.includes(id) ? data.saved.filter(x => x !== id) : [id, ...data.saved]
  data = { ...data, saved }
  listeners.forEach(listener => listener())
}

export function seats(m: Meal) { return m.maxParticipants - m.confirmedCount - 1 }
export function cost(m: Meal) { return m.estimatedCost == null ? '비용 미정' : m.estimatedCost.toLocaleString('ko-KR') + '원' }

function current(m: Meal, now: number): Meal {
  const confirmedCount = data.requests.filter(p => p.meetingId === m.id && p.status === 'CONFIRMED').length
  const closed = m.status === 'CLOSED' || Date.parse(m.meetAt) <= now
  return { ...m, confirmedCount, status: closed ? 'CLOSED' : confirmedCount + 1 >= m.maxParticipants ? 'FULL' : 'OPEN' }
}

function lookup(id: string) {
  const m = data.meals.find(m => m.id === id)
  if (!m) throw Error('모임을 찾을 수 없어요.')
  return current(m, Date.now())
}

function actor(id: string) {
  if (!data.user || data.user !== id) throw Error('체험 계정을 확인해 주세요.')
}

function checkDraft(draft: MeetingDraft, count = 0) {
  if (!draft.title.trim() || !draft.location.trim() || !(Date.parse(draft.meetAt) > Date.now()))
    throw Error('제목, 만날 장소와 앞으로의 일시를 확인해 주세요.')
  if (!Number.isInteger(draft.maxParticipants) || draft.maxParticipants < Math.max(2, count + 1) || draft.maxParticipants > 8)
    throw Error('확정된 인원보다 정원을 줄일 수 없어요.')
  if (draft.estimatedCost != null && (!Number.isSafeInteger(draft.estimatedCost) || draft.estimatedCost < 0))
    throw Error('예상 비용을 확인해 주세요.')
}

function updateMeeting(id: string, draft: MeetingDraft) {
  const m = lookup(id)
  actor(m.hostId)
  if (m.status === 'CLOSED') throw Error('지난 모임은 수정할 수 없어요.')
  checkDraft(draft, m.confirmedCount)
  const updated = { ...m, ...draft, ...place(draft) }
  commit({ meals: data.meals.map(row => row.id === id ? updated : row) })
  return lookup(id)
}

function changeRequest(id: string, status: ParticipantStatus, cancel: boolean) {
  const p = data.requests.find(p => p.id === id)
  if (!p || p.status === 'CANCELLED') throw Error('처리할 신청이 없어요.')
  const m = lookup(p.meetingId)
  actor(cancel ? p.userId : m.hostId)
  if (m.status === 'CLOSED' || (!cancel && p.status !== 'PENDING') || status === 'PENDING')
    throw Error('이미 처리했거나 종료된 모임이에요.')
  if (status === 'CONFIRMED' && !seats(m)) throw Error('정원이 가득 찼어요.')
  const next = { ...p, status, denied: !cancel && status === 'CANCELLED' }
  commit({ requests: data.requests.map(row => row.id === id ? next : row) })
  return next
}

// Derive permissions from the selected mock identity at the time of each action.
export const meetings = {
  async getById(id) {
    return data.meals.some(m => m.id === id) ? lookup(id) : null
  },
  async create(hostId, draft) {
    actor(hostId)
    checkDraft(draft)
    const meal: Meal = { ...draft, hostId, id: crypto.randomUUID(), createdAt: new Date().toISOString(),
      status: 'OPEN', confirmedCount: 0, ...place(draft) }
    commit({ meals: [meal, ...data.meals] })
    return meal
  },
  async update(id, draft) { return updateMeeting(id, draft) },
  async requestJoin(meetingId, userId) {
    actor(userId)
    const m = lookup(meetingId)
    const prior = data.requests.find(p => p.meetingId === meetingId && p.userId === userId)
    if (m.hostId === userId || m.status !== 'OPEN' || (prior && prior.status !== 'CANCELLED'))
      throw Error('참여 신청이 가능한 모임인지 확인해 주세요.')
    const request = { id: crypto.randomUUID(), meetingId, userId, joinedAt: new Date().toISOString(), status: 'PENDING' as const }
    commit({ requests: [request, ...data.requests.filter(p => p !== prior)] })
    return request
  },
  async cancelJoin(meetingId, userId) {
    actor(userId)
    const p = data.requests.find(p => p.meetingId === meetingId && p.userId === userId)
    changeRequest(p?.id ?? '', 'CANCELLED', true)
  },
  async setParticipantStatus(id, status) { return changeRequest(id, status, false) },
} satisfies Pick<MeetingRepository, 'create' | 'getById' | 'update' | 'requestJoin' | 'cancelJoin' | 'setParticipantStatus'>

export type ReviewDraft = MeetingDraft & Pick<Meal, 'venue' | 'area'>
function place(draft: MeetingDraft) {
  const { area, venue } = draft as Partial<ReviewDraft>
  return { area: area || '둔산동', venue: venues.find(v => v.id === venue && v.area === area)?.id }
}

export function canChat(m: Meal) {
  return !!data.user && (m.hostId === data.user || data.requests.some(p =>
    p.meetingId === m.id && p.userId === data.user && p.status === 'CONFIRMED'))
}

function readChat(id: string) {
  if (!canChat(lookup(id))) throw Error('확정된 참여자만 대화할 수 있어요.')
  return data.messages.filter(row => row.meetingId === id)
}

export const chat = {
  async listMessages(id) { return readChat(id) },
  async sendMessage(meetingId, senderId, content) {
    actor(senderId)
    readChat(meetingId)
    if (!content.trim() || content.length > 500 || lookup(meetingId).status === 'CLOSED')
      throw Error('메시지와 모임 시간을 확인해 주세요.')
    const message = { meetingId, senderId, content: content.trim(), id: crypto.randomUUID(), createdAt: new Date().toISOString() }
    commit({ messages: [...data.messages, message] })
    return message
  },
} satisfies Pick<ChatRepository, 'listMessages' | 'sendMessage'>

export const auth = {
  async updateProfile(id: string, update: ProfileUpdate) {
    actor(id)
    const person = data.profiles.find(p => p.id === id)
    if (!person || !update.nickname?.trim()) throw Error('닉네임을 입력해 주세요.')
    const profile = { ...person, ...update }
    commit({ profiles: data.profiles.map(p => p.id === id ? profile : p) })
    return profile
  },
} satisfies Pick<AuthRepository, 'updateProfile'>

// Soonest first, with finished meals last. Matches the order promised by MeetingRepository.list.
function byTime(a: Meal, b: Meal) {
  return +(a.status === 'CLOSED') - +(b.status === 'CLOSED') || Date.parse(a.meetAt) - Date.parse(b.meetAt)
}

export function useReview() {
  const { user, profiles, meals, requests, saved, memoryOnly } = useSyncExternalStore(subscribe, snapshot)
  const now = useMeetingClock(meals)
  const person = (id: string) => profiles.find(p => p.id === id)
  const mine = (id: string) => requests.find(p => p.meetingId === id && p.userId === user)
  return { user, profiles, requests, saved, memoryOnly, person, mine,
    meals: meals.map(m => current(m, now)).sort(byTime), messages: readChat }
}
