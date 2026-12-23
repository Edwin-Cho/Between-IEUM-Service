// The demo data source: four sample people in one browser tab.
import type { MeetingDraft } from '../src/types/domain'
import { device } from './bookmarks'
import type { Meal, Notice, Request, Snapshot, Store } from './contracts'
import { clearDrafts } from './drafts'
import { fixtures, venues, type Sample } from './fixtures'
import { checkCancel, checkDecision, checkDraft, checkEdit, checkMessage, current, isActive, memberOf, type ReviewDraft } from './rules'
import { outdated } from './schedule'

const storeKey = 'ieum.review.tab.v2'
function start(): Sample {
  try {
    const source = sessionStorage.getItem(storeKey)
    if (source) {
      const state: Sample = JSON.parse(source)
      if ([state.meals, state.profiles, state.requests, state.messages, state.notices].every(Array.isArray) && state.reads) return { ...state, blocks: state.blocks ?? [], asked: state.asked ?? {} }
    }
  } catch { /* Storage may be unavailable in a private tab. */ }
  return fixtures()
}

/** crypto.randomUUID is missing on a plain http address, such as this computer seen from a phone on the same Wi-Fi. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('')

let data = start()
let memoryOnly = false
let view = show()
const listeners = new Set<() => void>()

function show(): Snapshot {
  const { reads, blocks, ...shared } = data
  const unread: Record<string, number> = {}
  for (const row of data.messages)
    if (row.senderId !== data.user && row.createdAt > (reads[data.user + '/' + row.meetingId] ?? ''))
      unread[row.meetingId] = (unread[row.meetingId] ?? 0) + 1
  return { ...shared, meals: data.meals.map(counted), saved: device.of(data.user), unread,
    blocked: blocks.filter(pair => pair.startsWith(data.user + '/')).map(pair => pair.split('/')[1]), rooms: {}, phase: 'ready',
    problem: memoryOnly ? { text: '저장 공간을 사용할 수 없어 새로고침하면 체험 내용이 사라져요.' } : null }
}
function refresh() {
  view = show()
  listeners.forEach(listener => listener())
}
device.subscribe(refresh)

function commit(change: Partial<Sample>) {
  data = { ...data, ...change }
  try {
    sessionStorage.setItem(storeKey, JSON.stringify(data))
    memoryOnly = false
  } catch { memoryOnly = true }
  refresh()
}

export function switchUser(user: string) {
  if (user && !data.profiles.some(p => p.id === user)) return
  if (!data.user) device.adopt(user)
  commit({ user })
}

export function resetDemo() {
  clearDrafts()
  device.clear()
  commit({ ...fixtures(), user: data.user })
}

function counted(m: Meal): Meal {
  return { ...m, confirmedCount: data.requests.filter(p => p.meetingId === m.id && p.status === 'CONFIRMED').length }
}

function lookup(id: string) {
  const m = data.meals.find(m => m.id === id)
  if (!m) throw Error('모임을 찾을 수 없어요.')
  return current(counted(m), Date.now())
}

function actor(id: string) {
  if (!data.user || data.user !== id) throw Error('체험 계정을 확인해 주세요.')
}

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
    return [{ id: newId(), userId, meetingId, kind, actorId: data.user, before, createdAt, readAt: null }]
  })
  return [...fresh, ...from.filter(n => !stale.includes(n))]
}

function endRequest(p: Request, ended?: Request['ended']) {
  return data.requests.map(row => row === p ? { ...p, status: 'CANCELLED' as const, ended } : row)
}

function place(draft: MeetingDraft) {
  const { area, venue } = draft as Partial<ReviewDraft>
  return { area: area || '둔산동', venue: venues.find(v => v.id === venue && v.area === area)?.id }
}

/** A block works in both directions, whoever set it. */
const apart = (a: string, b: string) => data.blocks.some(pair => pair === a + '/' + b || pair === b + '/' + a)

function readChat(id: string) {
  if (!memberOf(data, lookup(id))) throw Error('확정된 참여자만 대화할 수 있어요.')
  return data.messages.filter(row => row.meetingId === id)
}

// Permissions come from the selected sample person at the time of each action.
const meetings: Store['meetings'] = {
  async getById(id) {
    return data.meals.some(m => m.id === id) ? lookup(id) : null
  },
  async create(hostId, draft) {
    actor(hostId)
    checkDraft(draft)
    const meal: Meal = { ...draft, hostId, id: newId(), createdAt: new Date().toISOString(),
      status: 'OPEN', confirmedCount: 0, ...place(draft) }
    commit({ meals: [meal, ...data.meals] })
    return meal
  },
  async update(id, draft) {
    const m = lookup(id)
    actor(m.hostId)
    checkEdit(m, draft)
    const updated = { ...m, ...draft, ...place(draft) }
    commit({ meals: data.meals.map(row => row.id === id ? updated : row), notices: tell(diners(id), id, 'changed', { before: m, after: updated }) })
    return lookup(id)
  },
  async requestJoin(meetingId, userId) {
    actor(userId)
    const m = lookup(meetingId)
    const prior = data.requests.find(p => p.meetingId === meetingId && p.userId === userId)
    if (m.hostId === userId || m.status !== 'OPEN' || (prior && prior.status !== 'CANCELLED'))
      throw Error('참여 신청이 가능한 모임인지 확인해 주세요.')
    if (apart(userId, m.hostId)) throw Error('지금은 신청할 수 없는 모임이에요.')
    const request = { id: newId(), meetingId, userId, joinedAt: new Date().toISOString(), status: 'PENDING' as const }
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
    checkDecision(m, p, status)
    if (status === 'CONFIRMED') {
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
    const people = diners(id)
    checkCancel(m, people.length, reason)
    commit({ meals: data.meals.map(row => row.id === id ? { ...m, status: 'CLOSED' as const, cancelReason: reason.trim() } : row),
      notices: tell(people, id, 'cancelled') })
  },
}

const chat: Store['chat'] = {
  async listMessages(id) { return readChat(id) },
  async sendMessage(meetingId, senderId, content) {
    actor(senderId)
    readChat(meetingId)
    checkMessage(lookup(meetingId), content)
    const message = { meetingId, senderId, content: content.trim(), id: newId(), createdAt: new Date().toISOString() }
    commit({ messages: [...data.messages, message] })
    return message
  },
  async markRead(meetingId, userId) {
    actor(userId)
    const last = readChat(meetingId).at(-1)?.createdAt
    const key = userId + '/' + meetingId
    if (last && last > (data.reads[key] ?? '')) commit({ reads: { ...data.reads, [key]: last } })
  },
}

// The same rules as the proposed database functions. A report goes nowhere, and the screen says so.
const safety: Store['safety'] = {
  async block(id) {
    const { user } = data
    if (!user || id === user || !data.profiles.some(p => p.id === id)) throw Error('차단할 수 없는 사람이에요.')
    if (data.blocks.includes(user + '/' + id)) return
    let { requests, notices } = data
    for (const p of data.requests) {
      const m = lookup(p.meetingId)
      if (p.status !== 'PENDING' || m.status === 'CLOSED') continue
      const declined = m.hostId === user && p.userId === id
      if (!declined && !(m.hostId === id && p.userId === user)) continue
      requests = requests.map(row => row === p ? { ...p, status: 'CANCELLED', ended: declined ? 'declined' : undefined } : row)
      if (declined) notices = tell([id], m.id, 'declined', undefined, notices)
    }
    commit({ blocks: [user + '/' + id, ...data.blocks], requests, notices })
  },
  async unblock(id) { commit({ blocks: data.blocks.filter(pair => pair !== data.user + '/' + id) }) },
  async report({ meetingId, userId, messageId }) {
    const m = lookup(meetingId)
    const about = messageId ? readChat(meetingId).find(row => row.id === messageId)?.senderId : userId ?? m.hostId
    const known = about === m.hostId || messageId || data.requests.some(p => p.meetingId === meetingId && p.userId === about
      && (m.hostId === data.user || (p.status === 'CONFIRMED' && memberOf(data, m))))
    if (!data.user || !about || about === data.user || !known) throw Error('신고할 수 없는 대상이에요.')
  },
}

const help: Store['help'] = {
  async list() { return data.asked[data.user] ?? [] },
  async send(topic, content) {
    commit({ asked: { ...data.asked, [data.user]: [{ id: newId(), topic, content, createdAt: new Date().toISOString() }, ...data.asked[data.user] ?? []] } })
  },
}

export const mock: Store = {
  snapshot: () => view,
  subscribe(listener) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  async reload() { refresh() },
  openRoom: () => () => {},
  meetings,
  chat,
  help,
  safety,
  notices: {
    async markRead(userId, ids) {
      actor(userId)
      commit({ notices: markSeen(n => n.userId === userId && ids.includes(n.id)) })
    },
  },
  bookmarks: {
    async set(userId, meetingId, saved) {
      if (userId !== data.user) throw Error('체험 계정을 확인해 주세요.')
      device.set(userId, meetingId, saved)
    },
  },
  auth: {
    async updateProfile(id, update) {
      actor(id)
      const person = data.profiles.find(p => p.id === id)
      if (!person || !update.nickname?.trim()) throw Error('닉네임을 입력해 주세요.')
      const profile = { ...person, ...update }
      commit({ profiles: data.profiles.map(p => p.id === id ? profile : p) })
      return profile
    },
  },
}
