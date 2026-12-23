import { useSyncExternalStore } from 'react'
import type { AuthRepository, ChatRepository, MeetingRepository } from '../src/services/types'
import type { MeetingDraft, ProfileUpdate } from '../src/types/domain'
import { useMeetingClock } from '../src/features/discovery/useMeetingClock'
import type { BookmarkRepository, ChatReadRepository, HostRepository, Meal, Notice, NoticeRepository, Request, Snapshot } from './contracts'
import { clearDrafts } from './drafts'
import { fixtures, venues } from './fixtures'
import { outdated } from './schedule'

const storeKey = 'ieum.review.tab.v2'
const bookmarkKey = 'ieum.review.bookmarks.v1'
function start(): Snapshot {
  try {
    const source = sessionStorage.getItem(storeKey)
    if (source) {
      const state: Snapshot = JSON.parse(source)
      if ([state.meals, state.profiles, state.requests, state.messages, state.notices].every(Array.isArray) && state.reads) return state
    }
  } catch { /* Storage may be unavailable in a private tab. */ }
  return fixtures()
}

type Bookmarks = Record<string, string[]>
function readBookmarks(): Bookmarks {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(bookmarkKey) ?? '{}')
    return Object.fromEntries(Object.entries(stored ?? {}).filter(([, ids]) => Array.isArray(ids)))
  } catch { return {} }
}

// Sample meals belong to this tab. Bookmarks stay on this device, separately for each account.
let data = { ...start(), bookmarks: readBookmarks(), memoryOnly: false }
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const snapshot = () => data
function update(change: Partial<typeof data>) {
  data = { ...data, ...change }
  listeners.forEach(listener => listener())
}
globalThis.addEventListener?.('storage', e => { if (e.key === bookmarkKey) update({ bookmarks: readBookmarks() }) })

function commit(change: Partial<Snapshot>) {
  const { user, meals, requests, profiles, messages, notices, reads } = { ...data, ...change }
  let memoryOnly = false
  try { sessionStorage.setItem(storeKey, JSON.stringify({ user, meals, requests, profiles, messages, notices, reads })) }
  catch { memoryOnly = true }
  update({ ...change, memoryOnly })
}

function storeBookmarks(bookmarks: Bookmarks) {
  try { localStorage.setItem(bookmarkKey, JSON.stringify(bookmarks)) } catch { /* They last until the page closes. */ }
  update({ bookmarks })
}
const savedBy = (user: string) => data.bookmarks[user] ?? []

export function switchUser(user: string) {
  if (user && !data.profiles.some(p => p.id === user)) return
  if (user && !data.user && savedBy('').length)
    storeBookmarks({ ...data.bookmarks, '': [], [user]: [...new Set([...savedBy(''), ...savedBy(user)])] })
  commit({ user })
}

export function resetDemo() {
  clearDrafts()
  storeBookmarks({})
  commit({ ...fixtures(), user: data.user })
}

export const bookmarks = {
  async set(userId, meetingId, saved) {
    if (userId !== data.user) throw Error('체험 계정을 확인해 주세요.')
    const rest = savedBy(userId).filter(id => id !== meetingId)
    storeBookmarks({ ...data.bookmarks, [userId]: saved ? [meetingId, ...rest] : rest })
  },
} satisfies BookmarkRepository

export function seats(m: Meal) { return m.maxParticipants - m.confirmedCount - 1 }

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

const isActive = (p: Request) => p.status !== 'CANCELLED'
function diners(meetingId: string) {
  return data.requests.filter(p => p.meetingId === meetingId && isActive(p)).map(p => p.userId)
}

const markSeen = (match: (n: Notice) => boolean) =>
  data.notices.map(n => !n.readAt && match(n) ? { ...n, readAt: new Date().toISOString() } : n)

// Add one notice per person. A later outcome replaces unread news it makes pointless.
function tell(people: string[], meetingId: string, kind: Notice['kind'], changes?: { before: Meal; after: Meal },
  from = data.notices) {
  const createdAt = new Date().toISOString()
  const ends = ['declined', 'removed', 'cancelled'].includes(kind)
  const stale = from.filter(n => !n.readAt && n.meetingId === meetingId && people.includes(n.userId)
    && (ends || (kind === 'changed' && n.kind === kind)))
  const fresh = people.flatMap((userId): Notice[] => {
    // Two edits before the diner looks become one notice, compared with the terms they last saw.
    const seen = stale.find(n => n.userId === userId && n.kind === 'changed')?.before
    const before = changes && outdated({ ...changes.before, ...seen }, changes.after)
    if (before && !Object.keys(before).length) return []
    return [{ id: crypto.randomUUID(), userId, meetingId, kind, actorId: data.user, before, createdAt, readAt: null }]
  })
  return [...fresh, ...from.filter(n => !stale.includes(n))]
}

function updateMeeting(id: string, draft: MeetingDraft) {
  const m = lookup(id)
  actor(m.hostId)
  if (m.status === 'CLOSED') throw Error('지난 모임은 수정할 수 없어요.')
  checkDraft(draft, m.confirmedCount)
  const updated = { ...m, ...draft, ...place(draft) }
  commit({ meals: data.meals.map(row => row.id === id ? updated : row), notices: tell(diners(id), id, 'changed', { before: m, after: updated }) })
  return lookup(id)
}

function endRequest(p: Request, ended?: Request['ended']) {
  return data.requests.map(row => row === p ? { ...p, status: 'CANCELLED' as const, ended } : row)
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
    commit({ requests: [request, ...data.requests.filter(p => p !== prior)],
      notices: markSeen(n => n.userId === userId && n.meetingId === meetingId) })
    return request
  },
  async cancelJoin(meetingId, userId) {
    actor(userId)
    const m = lookup(meetingId)
    const p = data.requests.find(p => p.meetingId === meetingId && p.userId === userId && isActive(p))
    if (!p) throw Error('취소할 신청이 없어요.')
    if (m.status === 'CLOSED') throw Error('이미 종료된 모임이에요.')
    const seen = markSeen(n => n.userId === userId && n.meetingId === meetingId)
    // The host only needs to hear about a seat that was already taken.
    commit({ requests: endRequest(p), notices: p.status === 'CONFIRMED' ? tell([m.hostId], meetingId, 'left', undefined, seen) : seen })
  },
  /** Approve or decline a request, or remove a confirmed diner. The team's contract uses CANCELLED for both endings. */
  async setParticipantStatus(id, status) {
    const p = data.requests.find(p => p.id === id && isActive(p))
    if (!p) throw Error('처리할 신청이 없어요.')
    const m = lookup(p.meetingId)
    actor(m.hostId)
    if (m.status === 'CLOSED' || status === 'PENDING' || status === p.status) throw Error('이미 처리했거나 종료된 모임이에요.')
    if (status === 'CONFIRMED') {
      if (!seats(m)) throw Error('정원이 가득 찼어요.')
      const next = { ...p, status }
      commit({ requests: data.requests.map(row => row === p ? next : row), notices: tell([p.userId], m.id, 'approved') })
      return next
    }
    const ended = p.status === 'PENDING' ? 'declined' : 'removed'
    commit({ requests: endRequest(p, ended), notices: tell([p.userId], m.id, ended) })
    return { ...p, status }
  },
  async cancel(id, reason) {
    const m = lookup(id)
    actor(m.hostId)
    if (m.status === 'CLOSED') throw Error('이미 종료된 모임이에요.')
    const people = diners(id)
    const cancelReason = reason.trim()
    if (people.length && (!cancelReason || cancelReason.length > 60)) throw Error('참여자에게 알릴 취소 이유를 적어 주세요.')
    commit({ meals: data.meals.map(row => row.id === id ? { ...m, status: 'CLOSED' as const, cancelReason } : row),
      notices: tell(people, id, 'cancelled') })
  },
} satisfies HostRepository & Pick<MeetingRepository, 'create' | 'getById' | 'update' | 'requestJoin' | 'cancelJoin' | 'setParticipantStatus'>

export const notices = {
  async markRead(userId, ids) {
    actor(userId)
    commit({ notices: markSeen(n => n.userId === userId && ids.includes(n.id)) })
  },
} satisfies NoticeRepository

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
  async markRead(meetingId, userId) {
    actor(userId)
    const last = readChat(meetingId).at(-1)?.createdAt
    const key = userId + '/' + meetingId
    if (last && last > (data.reads[key] ?? '')) commit({ reads: { ...data.reads, [key]: last } })
  },
} satisfies ChatReadRepository & Pick<ChatRepository, 'listMessages' | 'sendMessage'>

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
  const { user, profiles, requests, messages, notices, reads, memoryOnly, ...state } = useSyncExternalStore(subscribe, snapshot)
  const now = useMeetingClock(state.meals)
  const meals = state.meals.map(m => current(m, now)).sort(byTime)
  const person = (id: string) => profiles.find(p => p.id === id)
  const mine = (id: string) => requests.find(p => p.meetingId === id && p.userId === user)
  const joined = (id: string) => !!mine(id) && isActive(mine(id)!)
  return { user, profiles, requests, memoryOnly, person, mine, meals, messages: readChat,
    saved: savedBy(user),
    /** Everything on the viewer's own calendar, hosted or joined, except cancelled meals */
    agenda: meals.filter(m => user && m.cancelReason == null && (m.hostId === user || joined(m.id))),
    notices: notices.filter(n => n.userId === user),
    unread: (m: Meal) => canChat(m) ? messages.filter(row => row.meetingId === m.id && row.senderId !== user
      && row.createdAt > (reads[user + '/' + m.id] ?? '')).length : 0 }
}
