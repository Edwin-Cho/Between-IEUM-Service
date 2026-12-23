// Fills the same Snapshot from the team's repositories, plus what their contract does not cover yet.
// Not connected to anything: no file in this app imports a backend client. See Exchange/SUPABASE-AUDIT.md first.
import { placeOf, regionOf } from '../src/features/discovery/format'
import type { ChatConnectionStatus, Repositories } from '../src/services/types'
import type { Meeting, MeetingDraft, Message, Profile } from '../src/types/domain'
import { device } from './bookmarks'
import type { BookmarkRepository, ChatReadRepository, HostRepository, NoticeRepository, Request, Meal, Snapshot, Store } from './contracts'
import { checkCancel, checkDecision, checkDraft, checkEdit, checkMessage, current, isActive, type ReviewDraft } from './rules'

/** Everything the team's repositories do not offer. Each part needs a database change that is still undecided. */
export interface Extras {
  load(userId: string): Promise<{
    /** The viewer's own requests, including ended ones, which listMine leaves out */
    requests: Request[]
    /** Reason by meeting, for cancelled ones */
    cancelled: Record<string, string>
    notices: Snapshot['notices']
    saved: string[]
    unread: Record<string, number>
  }>
  host: HostRepository
  notices: NoticeRepository
  reads: ChatReadRepository
  bookmarks: BookmarkRepository
}

/** Runs on the team's current schema. Bookmarks stay on the device, and there are no notices or cancellations. */
export const basic: Extras = {
  load: async userId => ({ requests: [], cancelled: {}, notices: [], saved: device.of(userId), unread: {} }),
  host: { cancel: () => Promise.reject(Error('아직 모임을 취소할 수 없어요.')) },
  notices: { async markRead() {} },
  reads: { async markRead() {} },
  bookmarks: { async set(userId, id, saved) { device.set(userId, id, saved) } },
}

const empty: Snapshot = { user: '', profiles: [], meals: [], requests: [], messages: [], notices: [], saved: [], unread: {},
  phase: 'loading', problem: null, rooms: {} }

// The team stores the neighbourhood and the place in one column, as "area · place".
function toMeal(m: Meeting, cancelReason?: string): Meal {
  return { ...m, area: regionOf(m.location), location: placeOf(m.location), cancelReason }
}
function toDraft(draft: MeetingDraft): MeetingDraft {
  const { title, menuCategory, meetAt, maxParticipants, description, estimatedCost } = draft
  const area = (draft as Partial<ReviewDraft>).area
  return { title, menuCategory, meetAt, maxParticipants, description, estimatedCost,
    location: (area ? area + ' · ' : '') + draft.location.trim() }
}

export function createServerStore(team: Pick<Repositories, 'auth' | 'meetings' | 'chat'>, extras: Extras = basic): Store {
  let view = empty
  let known = false
  let turn = 0
  let latest = Promise.resolve()
  const people = new Map<string, Profile>()
  const listeners = new Set<() => void>()
  function update(change: Partial<Snapshot>) {
    view = { ...view, ...change }
    listeners.forEach(listener => listener())
  }

  // Only the newest load may write, so a slow answer never replaces a newer one or another account's data.
  function load() { return latest = fetchAll(++turn) }
  async function fetchAll(own: number): Promise<void> {
    if (view.phase === 'failed') update({ phase: 'loading' })
    try {
      if (!known) {
        const me = await team.auth.getCurrentUser()
        if (own !== turn) return latest
        known = true
        update({ user: me?.id ?? '' })
      }
      const { user } = view
      if (user) await adopt(user)
      const [all, mine, extra] = await Promise.all([
        team.meetings.list(),
        user ? team.meetings.listMine(user) : { hosted: [], joined: [] },
        user ? extras.load(user) : basic.load(''),
      ])
      const lists = await Promise.all([...mine.hosted, ...mine.joined].map(m => team.meetings.listParticipants(m.id)))
      const requests = new Map<string, Request>(lists.flat().map(p => [p.id, p]))
      for (const p of extra.requests) requests.set(p.id, p)
      await meet([user, ...all.map(m => m.hostId), ...[...requests.values()].map(p => p.userId)])
      if (own !== turn) return latest
      update({ meals: all.map(m => toMeal(m, extra.cancelled[m.id])), requests: [...requests.values()], profiles: [...people.values()],
        notices: extra.notices, saved: extra.saved, unread: extra.unread, phase: 'ready', problem: null })
    } catch (e) {
      if (own !== turn) return latest
      update({ phase: view.phase === 'ready' ? 'ready' : 'failed',
        problem: { text: e instanceof Error ? e.message : '잠시 후 다시 시도해 주세요.', retry: true } })
    }
  }

  async function meet(ids: string[]) {
    await Promise.all([...new Set(ids)].filter(id => id && !people.has(id)).map(async id => {
      const found = await team.auth.getProfile(id)
      people.set(id, found ?? { id, nickname: '이웃', bio: '', preferredCategories: [], preferredArea: '', trustScore: 0, createdAt: '' })
    }))
  }

  // Guest bookmarks move one by one, so a failure keeps the rest for the next visit.
  async function adopt(user: string) {
    for (const id of [...device.of('')].reverse()) {
      try { await extras.bookmarks.set(user, id, true) } catch { return }
      device.set('', id, false)
    }
  }

  function become(user: string) {
    if (known && user === view.user) return
    known = true
    update({ ...empty, user })
    void load()
  }

  /** Show the result of an action, or the state that made it fail. */
  async function write<T>(action: () => Promise<T>) {
    try { return await action() } finally { await load() }
  }

  function lookup(id: string) {
    const m = view.meals.find(m => m.id === id)
    if (!m) throw Error('모임을 찾을 수 없어요.')
    return current(m, Date.now())
  }

  function merge(rows: Message[]) {
    const all = new Map([...view.messages, ...rows].map(row => [row.id, row]))
    update({ messages: [...all.values()].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)) })
  }

  // Leave the callback before asking for data. The Supabase client can stall on calls made inside it.
  team.auth.onAuthChange(me => { setTimeout(() => become(me?.id ?? '')) })
  device.subscribe(() => { if (!view.user) update({ saved: device.of('') }) })
  globalThis.addEventListener?.('online', () => { void load() })
  globalThis.addEventListener?.('offline', () => {
    if (view.phase === 'ready') update({ problem: { text: '인터넷 연결이 끊겼어요. 마지막으로 불러온 내용이에요.' } })
  })
  globalThis.document?.addEventListener('visibilitychange', () => { if (!document.hidden) void load() })
  void load()

  return {
    snapshot: () => view,
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    reload: load,
    openRoom(id) {
      const { user } = view
      let open = true
      const link = (status: ChatConnectionStatus) => { if (open) update({ rooms: { ...view.rooms, [id]: status } }) }
      const read = () => team.chat.listMessages(id).then(rows => { if (open && view.user === user) merge(rows) }, () => link('closed'))
      const stop = team.chat.subscribe(id, row => { if (open && view.user === user) merge([row]) }, status => {
        link(status)
        // Read again once live, so nothing sent between the first read and the connection is missed.
        if (open && status === 'live') void read()
      })
      void read()
      return () => {
        open = false
        stop()
        const rooms = { ...view.rooms }
        delete rooms[id]
        update({ rooms })
      }
    },
    meetings: {
      async getById(id) {
        const m = await team.meetings.getById(id)
        return m && toMeal(m)
      },
      create: (hostId, draft) => write(async () => {
        checkDraft(draft)
        return toMeal(await team.meetings.create(hostId, toDraft(draft)))
      }),
      update: (id, draft) => write(async () => {
        checkEdit(lookup(id), draft)
        return toMeal(await team.meetings.update(id, toDraft(draft)))
      }),
      requestJoin: (id, userId) => write(() => team.meetings.requestJoin(id, userId)),
      cancelJoin: (id, userId) => write(() => team.meetings.cancelJoin(id, userId)),
      setParticipantStatus: (id, status) => write(async () => {
        const p = view.requests.find(p => p.id === id && isActive(p))
        if (!p) throw Error('처리할 신청이 없어요.')
        checkDecision(lookup(p.meetingId), p, status)
        return team.meetings.setParticipantStatus(id, status)
      }),
      cancel: (id, reason) => write(async () => {
        checkCancel(lookup(id), view.requests.filter(p => p.meetingId === id && isActive(p)).length, reason)
        return extras.host.cancel(id, reason.trim())
      }),
    },
    chat: {
      listMessages: id => team.chat.listMessages(id),
      async sendMessage(id, senderId, content) {
        checkMessage(lookup(id), content)
        const row = await team.chat.sendMessage(id, senderId, content.trim())
        merge([row])
        return row
      },
      async markRead(id, userId) {
        await extras.reads.markRead(id, userId)
        if (view.unread[id]) update({ unread: { ...view.unread, [id]: 0 } })
      },
    },
    notices: {
      async markRead(userId, ids) {
        await extras.notices.markRead(userId, ids)
        const readAt = new Date().toISOString()
        update({ notices: view.notices.map(n => ids.includes(n.id) && !n.readAt ? { ...n, readAt } : n) })
      },
    },
    bookmarks: {
      async set(userId, id, saved) {
        await (userId ? extras.bookmarks : basic.bookmarks).set(userId, id, saved)
        const rest = view.saved.filter(other => other !== id)
        update({ saved: saved ? [id, ...rest] : rest })
      },
    },
    auth: {
      async updateProfile(id, change) {
        const profile = await team.auth.updateProfile(id, change)
        people.set(id, profile)
        update({ profiles: [...people.values()] })
        return profile
      },
    },
  }
}
