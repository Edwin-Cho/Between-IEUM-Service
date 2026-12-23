// Fills the same Snapshot from the team's repositories, plus what their contract does not cover yet.
// Not connected to anything: no file in this app imports a backend client. See Exchange/SUPABASE-AUDIT.md first.
import { placeOf, regionOf } from '../src/features/discovery/format'
import type { AuthRepository, ChatConnectionStatus, ChatRepository, Repositories } from '../src/services/types'
import type { Meeting, MeetingDraft, Message, Profile } from '../src/types/domain'
import { device } from './bookmarks'
import { clearDrafts } from './drafts'
import type { AccountRepository, BookmarkRepository, HelpRepository, HostRepository, NoticeRepository, Request, Meal, SafetyRepository, Snapshot, Store } from './contracts'
import { checkCancel, checkDecision, checkDraft, checkEdit, checkMessage, current, isActive, type ReviewDraft } from './rules'

type Team = Pick<Repositories, 'auth' | 'meetings' | 'chat'> & Partial<Pick<Repositories, 'analytics'>>
type Person = Pick<Profile, 'id' | 'nickname'>

/** Everything the team's repositories do not offer. supabase.ts provides it on the proposed schema. */
export interface Extras {
  /** Throws when the login cannot be checked, which is not the same as being signed out. */
  currentUser: AuthRepository['getCurrentUser']
  /** An empty userId is a guest. */
  load(userId: string): Promise<{
    /** Every request this viewer may see, including their own ended ones */
    requests: Request[]
    /** Reason by meeting, for cancelled ones. Empty when the viewer may not read it. */
    cancelled: Record<string, string>
    notices: Snapshot['notices']
    saved: string[]
    unread: Record<string, number>
    /** Confirmed guests by meeting, when the team's own count cannot be used */
    seats?: Record<string, number>
  }>
  /** Leaves out people the viewer may not know. */
  people(ids: string[]): Promise<Person[]>
  /** Changes when there is something new. Without it, nothing is checked in the background. */
  version?(): Promise<string>
  host: HostRepository
  notices: NoticeRepository
  /** Instead of the team's, which says "live" up to a few seconds before messages arrive */
  subscribe?: ChatRepository['subscribe']
  /** Up to one message, or all of them */
  readChat(meetingId: string, lastMessageId?: string): Promise<void>
  bookmarks: BookmarkRepository
  safety?: SafetyRepository
  help: HelpRepository & {
    /** How many answers this person has not seen */
    news(): Promise<number>
  }
  account?: AccountRepository
}

/** Runs on the team's current schema. Bookmarks stay on the device, and there are no notices or cancellations. */
export const basic = (team: Team): Extras => ({
  currentUser: () => team.auth.getCurrentUser(),
  async load(userId) {
    const mine = userId ? await team.meetings.listMine(userId) : { hosted: [], joined: [] }
    const lists = await Promise.all([...mine.hosted, ...mine.joined].map(m => team.meetings.listParticipants(m.id)))
    return { requests: lists.flat(), cancelled: {}, notices: [], saved: device.of(userId), unread: {} }
  },
  people: async ids => (await Promise.all(ids.map(id => team.auth.getProfile(id)))).filter(p => p != null),
  host: { cancel: () => Promise.reject(Error('아직 모임을 취소할 수 없어요.')) },
  notices: { async markRead() {} },
  async readChat() {},
  bookmarks: { async set(userId, id, saved) { device.set(userId, id, saved) } },
  help: { list: async () => [], send: () => Promise.reject(Error('아직 문의를 받을 수 없어요.')), news: async () => 0 },
})

const empty: Snapshot = { user: '', profiles: [], meals: [], requests: [], messages: [], notices: [], saved: [], blocked: [], unread: {},
  phase: 'loading', problem: null, rooms: {} }

const stranger = (id: string): Profile =>
  ({ id, nickname: '이웃', bio: '', preferredCategories: [], preferredArea: '', trustScore: 0, createdAt: '' })
const minute = 60_000

// The team stores the neighbourhood and the place in one column, as "area · place".
function toMeal(m: Meeting, cancelReason?: string): Meal {
  return { ...m, area: regionOf(m.location), location: placeOf(m.location), cancelReason }
}
function toDraft(draft: MeetingDraft): MeetingDraft {
  const { title, menuCategory, meetAt, maxParticipants, description, estimatedCost } = draft
  // The first dot separates the two.
  const area = (draft as Partial<ReviewDraft>).area?.replaceAll('·', ' ').trim()
  return { title, menuCategory, meetAt, maxParticipants, description, estimatedCost,
    location: (area ? area + ' · ' : '') + draft.location.trim() }
}

export function createServerStore(team: Team, extras: Extras = basic(team)): Store {
  let view = empty
  let known = false
  let turn = 0
  /** The person asked to sign out, so it needs no explanation. */
  let leaving = false
  let expired = false
  /** A reset code signs the person in before the new password is saved. That login waits here, so the form stays open. */
  let held: { user?: string } | undefined
  /** The address that ticked both boxes during this visit. Its first login saves the agreement, and loading waits for that. */
  let ticked = ''
  let agreeing: Promise<unknown> = Promise.resolve()
  /** The person who is known to have agreed, so it is asked once */
  let agreedBy = ''
  let loadedAt = 0
  let activeAt = Date.now()
  let version: string | undefined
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
        const me = await extras.currentUser()
        if (own !== turn) return latest
        known = true
        update({ user: me?.id ?? '' })
      }
      const { user } = view
      if (user) await adopt(user)
      const [all, extra, blocked = [], answers, agreed] = await Promise.all([team.meetings.list(), extras.load(user), user ? extras.safety?.blocked() : undefined,
        user ? extras.help.news() : 0,
        !user || !extras.account || agreedBy === user || agreeing.then(() => extras.account!.agreed())])
      // One date that no browser can read must not take the whole page down.
      const readable = all.filter(m => !Number.isNaN(Date.parse(m.meetAt)))
      const met = await meet(user, [...all.map(m => m.hostId), ...extra.requests.map(p => p.userId), ...view.messages.map(row => row.senderId), ...blocked])
      if (own !== turn) return latest
      met()
      if (agreed) agreedBy = user
      loadedAt = Date.now()
      update({ meals: readable.map(m => toMeal({ ...m, confirmedCount: extra.seats?.[m.id] ?? m.confirmedCount }, extra.cancelled[m.id])),
        requests: extra.requests, notices: extra.notices, blocked, saved: user ? extra.saved : device.of(''), unread: extra.unread, phase: 'ready', mustAgree: !agreed, answers,
        problem: expired ? { text: '로그아웃됐어요. 계속하려면 다시 로그인해 주세요.' } : null })
    } catch (e) {
      if (own !== turn) return latest
      update({ phase: view.phase === 'ready' ? 'ready' : 'failed',
        problem: { text: e instanceof Error ? e.message : '잠시 후 다시 시도해 주세요.', retry: true } })
    }
  }

  // The viewer's own profile comes whole, everyone else's as a name. Someone unknown is asked for again next time.
  async function meet(user: string, ids: string[]) {
    const others = [...new Set(ids)].filter(id => id !== user && !people.has(id))
    const [me, found] = await Promise.all([user && !people.has(user) ? team.auth.getProfile(user) : null, others.length ? extras.people(others) : []])
    return () => {
      if (me) people.set(me.id, me)
      for (const p of found) people.set(p.id, { ...stranger(p.id), ...p })
      const all = new Set([...view.profiles.map(p => p.id), ...people.keys(), user, ...others].filter(Boolean))
      view = { ...view, profiles: [...all].map(id => people.get(id) ?? stranger(id)) }
    }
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
    expired = !!view.user && !user && !leaving
    leaving = false
    known = true
    people.clear()
    update({ ...empty, user })
    void load()
  }

  /** After it worked, so the figures never count a failed attempt. */
  const count = (...[name, properties]: Parameters<NonNullable<Team['analytics']>['track']>) => { void team.analytics?.track(name, properties, view.user || null) }
  /** If saving fails here, the person is asked again after the login. */
  function agreeAfter<T>(login: Promise<T>) {
    agreeing = login.then(() => extras.account!.agree()).catch(() => {})
    return login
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
    // Someone who left the meal is no longer in its list, but their messages still need a name.
    const { user, profiles } = view
    const unknown = rows.map(row => row.senderId).filter(id => !profiles.some(p => p.id === id))
    if (unknown.length) meet(user, unknown).then(met => { if (view.user === user) { met(); update({}) } }, () => { /* The next load asks again. */ })
  }

  const away = () => globalThis.document?.hidden || globalThis.navigator?.onLine === false
  /** Ask one small question a minute while the page is in use, and load only when the answer changed. */
  async function poll() {
    const { user } = view
    if (!extras.version || !user || view.phase !== 'ready' || away() || Date.now() - activeAt > 10 * minute) return
    try {
      const next = await extras.version()
      if (view.user !== user || next === version) return
      version = next
      void load()
    } catch { /* Not something the person asked for, so it stays quiet. */ }
  }
  const timer: unknown = setInterval(() => { void poll() }, minute)
  // Only Node has this. It lets the tests end.
  if (typeof timer === 'object') (timer as { unref(): void }).unref()
  for (const type of ['pointerdown', 'keydown']) globalThis.addEventListener?.(type, () => { activeAt = Date.now() }, { passive: true })

  // Leave the callback before asking for data. The Supabase client can stall on calls made inside it.
  // It also says "nobody" when a saved login could not be checked, so before the first check only a person counts.
  team.auth.onAuthChange(me => { setTimeout(() => {
    if (held && me) held.user = me.id
    else if (me || known) become(me?.id ?? '')
  }) })
  function release() {
    const user = held?.user
    held = undefined
    if (user) become(user)
  }
  device.subscribe(() => { if (!view.user) update({ saved: device.of('') }) })
  globalThis.addEventListener?.('online', () => { void load() })
  globalThis.addEventListener?.('offline', () => {
    if (view.phase === 'ready') update({ problem: { text: '인터넷 연결이 끊겼어요. 마지막으로 불러온 내용이에요.' } })
  })
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.hidden) return
    activeAt = Date.now()
    if (activeAt - loadedAt > 10_000) void load()
  })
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
      const stop = (extras.subscribe ?? team.chat.subscribe)(id, row => { if (open && view.user === user) merge([row]) }, status => {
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
        const m = toMeal(await team.meetings.create(hostId, toDraft(draft)))
        count('meeting_created', { meetingId: m.id, menuCategory: m.menuCategory, maxParticipants: m.maxParticipants })
        return m
      }),
      update: (id, draft) => write(async () => {
        checkEdit(lookup(id), draft)
        return toMeal(await team.meetings.update(id, toDraft(draft)))
      }),
      requestJoin: (id, userId) => write(async () => {
        const request = await team.meetings.requestJoin(id, userId)
        count('join_requested', { meetingId: id, menuCategory: lookup(id).menuCategory })
        return request
      }),
      cancelJoin: (id, userId) => write(async () => {
        await team.meetings.cancelJoin(id, userId)
        count('join_cancelled', { meetingId: id, reason: 'user_cancelled' })
      }),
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
        count('chat_message_sent', { meetingId: id, messageLength: row.content.length })
        return row
      },
      async markRead(id) {
        // In an open room, a message that has not arrived here yet stays unread.
        await extras.readChat(id, view.rooms[id] && view.messages.findLast(row => row.meetingId === id)?.id)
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
        if (userId) await extras.bookmarks.set(userId, id, saved)
        else device.set('', id, saved)
        const rest = view.saved.filter(other => other !== id)
        update({ saved: saved ? [id, ...rest] : rest })
      },
    },
    auth: {
      async updateProfile(id, change) {
        const profile = await team.auth.updateProfile(id, change)
        people.set(id, profile)
        update({ profiles: view.profiles.map(p => p.id === id ? profile : p) })
        return profile
      },
    },
    account: extras.account && {
      ...extras.account,
      signIn: (email, password) => team.auth.signIn(email, password),
      async signUp(email, password, nickname) {
        try { await agreeAfter(team.auth.signUp(email, password, nickname)) } catch (e) {
          // The team reports the normal next step as an error.
          if (!(e instanceof Error && e.message.startsWith('가입 확인 메일'))) throw e
          ticked = email
          return false
        }
        return true
      },
      confirm(email, code) {
        const login = extras.account!.confirm(email, code)
        return ticked === email ? agreeAfter(login) : login
      },
      agree: () => write(() => extras.account!.agree()),
      async resetPassword(email, code, password) {
        held ??= {}
        try { await extras.account!.resetPassword(email, code, password) } catch (e) {
          await new Promise(resolve => setTimeout(resolve)) // The login of an accepted code arrives one step later.
          if (!held?.user) held = undefined
          throw e
        }
        await new Promise(resolve => setTimeout(resolve))
        release()
      },
      leaveReset: release,
      async signOut() {
        leaving = true
        try { await team.auth.signOut() } catch (e) { leaving = false; throw e }
      },
      async remove(password) {
        leaving = true
        try { await extras.account!.remove(password) } catch (e) { leaving = false; throw e }
        clearDrafts()
      },
    },
    help: {
      async list() {
        const rows = await extras.help.list()
        if (view.answers) update({ answers: 0 })
        return rows
      },
      send: (topic, content) => extras.help.send(topic, content),
    },
    insights: team.analytics,
    safety: extras.safety && {
      report: report => extras.safety!.report(report),
      block: id => write(() => extras.safety!.block(id)),
      unblock: id => write(() => extras.safety!.unblock(id)),
    },
  }
}
