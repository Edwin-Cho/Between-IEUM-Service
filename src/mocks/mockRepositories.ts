/**
 * Mock Repository — 브라우저 localStorage 에 저장되는 동작 가능한 구현
 * VITE_DATA_SOURCE=mock(기본) 또는 Supabase 키가 없을 때 사용됩니다.
 * 데이터 초기화: 개발자 도구 콘솔에서 localStorage.removeItem('ieum.mock.db.v1')
 */
import {
  ANALYTICS_EVENT_NAMES,
  ANALYTICS_FUNNEL,
  MENU_CATEGORIES,
  type AnalyticsEventName,
  type AnalyticsSummary,
  type AuthUser,
  type Meeting,
  type MeetingFilter,
  type MeetingParticipant,
  type Message,
  type Profile,
} from '../types/domain'
import type {
  AnalyticsRepository,
  AuthRepository,
  ChatRepository,
  MeetingRepository,
  Repositories,
} from '../services/types'
import { getSessionId } from '../services/session'
import { createSeedDatabase, DEMO_USER_ID, type MockDatabase, type StoredMeeting } from './seedData'

const DB_KEY = 'ieum.mock.db.v1'
const CURRENT_USER_KEY = 'ieum.mock.currentUserId'
/** 로딩 상태를 화면에서 확인할 수 있도록 약간의 지연 */
const LATENCY_MS = 150

const delay = () => new Promise<void>((resolve) => setTimeout(resolve, LATENCY_MS))

function loadDb(): MockDatabase {
  const raw = localStorage.getItem(DB_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as MockDatabase
      if (parsed.version === 1) {
        // 예전 버전이 저장해 둔 비밀번호가 남아 있으면 바로 지웁니다.
        if (parsed.users.some((u) => 'password' in u)) saveDb(parsed)
        return parsed
      }
    } catch {
      // 손상된 데이터는 새 시드로 교체
    }
  }
  const seeded = createSeedDatabase()
  saveDb(seeded)
  return seeded
}

/** 비밀번호는 저장하지 않습니다 — 로그인 확인은 코드 안의 체험 계정 목록(seedLogins)으로만 합니다. */
function saveDb(db: MockDatabase): void {
  const users = db.users.map(({ id, email }) => ({ id, email }))
  localStorage.setItem(DB_KEY, JSON.stringify({ ...db, users }))
}

let logins: Map<string, { id: string; password: string }> | null = null
/** 시드에 들어 있는 체험 계정(이메일 → id·비밀번호). 저장소가 아니라 메모리에만 있습니다. */
function seedLogins() {
  logins ??= new Map(
    createSeedDatabase().users.map((u) => [u.email, { id: u.id, password: u.password ?? '' }]),
  )
  return logins
}

/** 탭에 남은 작성 초안 — 각 화면은 이 접두어로 sessionStorage 에 저장하고, 로그아웃 시 함께 지웁니다. */
export const DRAFT_KEY_PREFIX = 'ieum.draft.'

/** 읽기-수정-저장을 한 번에 */
function mutate<T>(fn: (db: MockDatabase) => T): T {
  const db = loadDb()
  const result = fn(db)
  saveDb(db)
  return result
}

function toLocalDate(iso: string): string {
  const d = new Date(iso)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

function confirmedCount(db: MockDatabase, meetingId: string): number {
  return db.participants.filter((p) => p.meetingId === meetingId && p.status === 'CONFIRMED').length
}

function effectiveStatus(meeting: StoredMeeting): Meeting['status'] {
  if (meeting.status === 'CLOSED' || Date.parse(meeting.meetAt) <= Date.now()) return 'CLOSED'
  return meeting.status
}

function withCount(db: MockDatabase, meeting: StoredMeeting): Meeting {
  return { ...meeting, status: effectiveStatus(meeting), confirmedCount: confirmedCount(db, meeting.id) }
}

/** 확정 인원(호스트 포함)이 정원에 닿으면 FULL, 자리가 나면 다시 OPEN (수동 CLOSED 는 유지) */
function syncMeetingStatus(db: MockDatabase, meetingId: string): void {
  const meeting = db.meetings.find((m) => m.id === meetingId)
  if (!meeting || meeting.status === 'CLOSED') return
  meeting.status = confirmedCount(db, meetingId) + 1 >= meeting.maxParticipants ? 'FULL' : 'OPEN'
}

function matchesFilter(meeting: StoredMeeting, filter: MeetingFilter): boolean {
  if (filter.menuCategory && meeting.menuCategory !== filter.menuCategory) return false
  if (filter.status && effectiveStatus(meeting) !== filter.status) return false
  if (filter.location && !meeting.location.includes(filter.location.trim())) return false
  if (filter.date && toLocalDate(meeting.meetAt) !== filter.date) return false
  if (filter.query) {
    const q = filter.query.trim().toLowerCase()
    const hay = `${meeting.title} ${meeting.description} ${meeting.menuCategory} ${meeting.location}`.toLowerCase()
    if (q && !hay.includes(q)) return false
  }
  return true
}

function isMember(db: MockDatabase, meetingId: string, userId: string): boolean {
  const meeting = db.meetings.find((m) => m.id === meetingId)
  if (!meeting) return false
  return (
    meeting.hostId === userId ||
    db.participants.some((p) => p.meetingId === meetingId && p.userId === userId && p.status === 'CONFIRMED')
  )
}

// ---------------------------------------------------------------- Auth

const authListeners = new Set<(user: AuthUser | null) => void>()

function currentUser(db: MockDatabase): AuthUser | null {
  const id = localStorage.getItem(CURRENT_USER_KEY)
  const user = id ? db.users.find((u) => u.id === id) : undefined
  return user ? { id: user.id, email: user.email } : null
}

function setCurrentUser(user: AuthUser | null): void {
  if (user) localStorage.setItem(CURRENT_USER_KEY, user.id)
  else localStorage.removeItem(CURRENT_USER_KEY)
  authListeners.forEach((listener) => listener(user))
}

const mockAuth: AuthRepository = {
  async getCurrentUser() {
    return currentUser(loadDb())
  },

  // Mock 모드는 미리 만든 체험 계정만 씁니다. 입력한 비밀번호를 브라우저에 남기지 않도록 새 가입은 받지 않습니다.
  async signUp() {
    await delay()
    throw new Error('체험 모드에서는 새 계정을 만들 수 없어요. 체험 계정으로 시작해 주세요.')
  },

  async signIn(email, password) {
    await delay()
    const normalized = email.trim().toLowerCase()
    const login = seedLogins().get(normalized)
    if (!login || login.password !== password || !loadDb().users.some((u) => u.id === login.id)) {
      throw new Error('이메일 또는 비밀번호가 올바르지 않아요.')
    }
    const user = { id: login.id, email: normalized }
    setCurrentUser(user)
    return user
  },

  async signInDemo() {
    await delay()
    const demo = loadDb().users.find((u) => u.id === DEMO_USER_ID)
    if (!demo) throw new Error('데모 계정을 찾을 수 없어요. 데이터를 초기화해 주세요.')
    const user = { id: demo.id, email: demo.email }
    setCurrentUser(user)
    return user
  },

  async signOut() {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith(DRAFT_KEY_PREFIX)) sessionStorage.removeItem(key)
    }
    setCurrentUser(null)
  },

  onAuthChange(callback) {
    authListeners.add(callback)
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === localStorage && (event.key === CURRENT_USER_KEY || event.key === null)) {
        callback(currentUser(loadDb()))
      }
    }
    window.addEventListener('storage', onStorage)
    return () => {
      authListeners.delete(callback)
      window.removeEventListener('storage', onStorage)
    }
  },

  async getProfile(userId) {
    await delay()
    return loadDb().profiles.find((p) => p.id === userId) ?? null
  },

  async getNicknames(userIds) {
    await delay()
    const ids = new Set(userIds)
    return Object.fromEntries(loadDb().profiles.filter((p) => ids.has(p.id)).map((p) => [p.id, p.nickname]))
  },

  async updateProfile(userId, update) {
    await delay()
    return mutate((db) => {
      const profile = db.profiles.find((p) => p.id === userId)
      if (!profile) throw new Error('프로필을 찾을 수 없어요.')
      Object.assign(profile, update)
      return { ...profile } satisfies Profile
    })
  },
}

// ---------------------------------------------------------------- Meetings

const mockMeetings: MeetingRepository = {
  async list(filter = {}) {
    await delay()
    const db = loadDb()
    return db.meetings
      .filter((m) => matchesFilter(m, filter))
      .sort((a, b) => a.meetAt.localeCompare(b.meetAt))
      .map((m) => withCount(db, m))
  },

  async getById(id) {
    await delay()
    const db = loadDb()
    const meeting = db.meetings.find((m) => m.id === id)
    return meeting ? withCount(db, meeting) : null
  },

  async create(hostId, draft) {
    await delay()
    return mutate((db) => {
      const meeting: StoredMeeting = {
        ...draft,
        estimatedCost: draft.estimatedCost ?? null,
        id: `meeting-${crypto.randomUUID()}`,
        hostId,
        status: 'OPEN',
        createdAt: new Date().toISOString(),
      }
      db.meetings.push(meeting)
      return withCount(db, meeting)
    })
  },

  async update(id, draft) {
    await delay()
    return mutate((db) => {
      const meeting = db.meetings.find((m) => m.id === id)
      if (!meeting) throw new Error('모임을 찾을 수 없어요.')
      if (draft.maxParticipants !== meeting.maxParticipants && draft.maxParticipants < confirmedCount(db, id) + 1) {
        throw new Error('이미 확정된 인원보다 최대 인원을 줄일 수 없어요.')
      }
      // A persisted CLOSED status stays closed, including after rescheduling.
      Object.assign(meeting, draft)
      syncMeetingStatus(db, id)
      return withCount(db, meeting)
    })
  },

  async listMine(userId) {
    await delay()
    const db = loadDb()
    const mine = db.participants.filter((p) => p.userId === userId && p.status !== 'CANCELLED')
    const joinedIds = new Set(mine.map((p) => p.meetingId))
    const myStatus = Object.fromEntries(mine.map((p) => [p.meetingId, p.status]))
    const byTime = (a: StoredMeeting, b: StoredMeeting) => a.meetAt.localeCompare(b.meetAt)
    return {
      hosted: db.meetings.filter((m) => m.hostId === userId).sort(byTime).map((m) => withCount(db, m)),
      joined: db.meetings.filter((m) => joinedIds.has(m.id)).sort(byTime).map((m) => withCount(db, m)),
      myStatus,
    }
  },

  async listParticipants(meetingId) {
    await delay()
    return loadDb().participants.filter((p) => p.meetingId === meetingId)
  },

  async requestJoin(meetingId, userId) {
    await delay()
    return mutate((db) => {
      if (currentUser(db)?.id !== userId) throw new Error('본인만 신청할 수 있어요.')
      const meeting = db.meetings.find((m) => m.id === meetingId)
      if (!meeting) throw new Error('모임을 찾을 수 없어요.')
      if (meeting.hostId === userId) throw new Error('내가 만든 모임에는 신청할 수 없어요.')
      if (Date.parse(meeting.meetAt) <= Date.now()) throw new Error('이미 지난 모임에는 신청할 수 없어요.')
      if (meeting.status !== 'OPEN') throw new Error('모집이 마감된 모임이에요.')
      const existing = db.participants.find((p) => p.meetingId === meetingId && p.userId === userId)
      if (existing) {
        if (existing.status !== 'CANCELLED') throw new Error('이미 신청한 모임이에요.')
        existing.status = 'PENDING'
        existing.joinedAt = new Date().toISOString()
        return { ...existing }
      }
      const participant: MeetingParticipant = {
        id: `part-${crypto.randomUUID()}`,
        meetingId,
        userId,
        status: 'PENDING',
        joinedAt: new Date().toISOString(),
      }
      db.participants.push(participant)
      return participant
    })
  },

  async cancelJoin(meetingId, userId) {
    await delay()
    mutate((db) => {
      if (currentUser(db)?.id !== userId) throw new Error('본인만 신청을 취소할 수 있어요.')
      const meeting = db.meetings.find((m) => m.id === meetingId)
      if (meeting && Date.parse(meeting.meetAt) <= Date.now()) {
        throw new Error('이미 지난 모임은 참여를 취소할 수 없어요.')
      }
      const existing = db.participants.find((p) => p.meetingId === meetingId && p.userId === userId)
      if (!existing || existing.status === 'CANCELLED') throw new Error('취소할 신청이 없어요.')
      existing.status = 'CANCELLED'
      syncMeetingStatus(db, meetingId)
    })
  },

  async setParticipantStatus(participantId, status, expectedJoinedAt) {
    await delay()
    return mutate((db) => {
      const participant = db.participants.find((p) => p.id === participantId)
      if (!participant) throw new Error('신청 정보를 찾을 수 없어요.')
      const meeting = db.meetings.find((m) => m.id === participant.meetingId)
      const actor = currentUser(db)
      const isHost = !!actor && meeting?.hostId === actor.id
      const isSelfCancel = !!actor && actor.id === participant.userId && status === 'CANCELLED'
      if (!meeting || (!isHost && !isSelfCancel)) throw new Error('모임 호스트만 신청을 승인하거나 거절할 수 있어요.')
      if (status !== 'CONFIRMED' && status !== 'CANCELLED') throw new Error('잘못된 신청 상태예요.')
      if (participant.status !== 'PENDING' || (expectedJoinedAt !== undefined && participant.joinedAt !== expectedJoinedAt)) {
        throw new Error('신청 상태가 변경되었어요. 목록을 다시 확인해 주세요.')
      }
      if (Date.parse(meeting.meetAt) <= Date.now()) throw new Error('이미 지난 모임의 신청은 변경할 수 없어요.')
      if (status === 'CONFIRMED' && (meeting.status === 'CLOSED' || confirmedCount(db, meeting.id) + 1 >= meeting.maxParticipants)) {
        throw new Error('모집이 마감되었거나 정원이 가득 찼어요.')
      }
      participant.status = status
      syncMeetingStatus(db, participant.meetingId)
      return { ...participant }
    })
  },
}

// ---------------------------------------------------------------- Chat

const chatListeners = new Map<string, Set<(message: Message) => void>>()

function compareMessages(a: Message, b: Message): number {
  return Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id)
}

const mockChat: ChatRepository = {
  async listMessages(meetingId) {
    await delay()
    const db = loadDb()
    const user = currentUser(db)
    if (!user || !isMember(db, meetingId, user.id)) throw new Error('확정된 참여자만 채팅을 볼 수 있어요.')
    return db.messages
      .filter((m) => m.meetingId === meetingId)
      .sort(compareMessages)
  },

  async listLastMessages(meetingIds) {
    await delay()
    const db = loadDb()
    const user = currentUser(db)
    if (!user) return {}
    const allowed = new Set(meetingIds.filter((id) => isMember(db, id, user.id)))
    const latest = new Map<string, Message>()
    for (const message of db.messages) {
      if (!allowed.has(message.meetingId)) continue
      const previous = latest.get(message.meetingId)
      if (!previous || compareMessages(previous, message) < 0) latest.set(message.meetingId, message)
    }
    return Object.fromEntries(latest)
  },

  async sendMessage(meetingId, senderId, content) {
    const text = content.trim()
    if (!text) throw new Error('메시지를 입력해 주세요.')
    if (Array.from(text).length > 1000) throw new Error('메시지는 1000자 이하로 입력해 주세요.')
    const message = mutate((db) => {
      if (currentUser(db)?.id !== senderId || !isMember(db, meetingId, senderId)) throw new Error('확정된 참여자만 메시지를 보낼 수 있어요.')
      const created: Message = {
        id: `msg-${crypto.randomUUID()}`,
        meetingId,
        senderId,
        content: text,
        createdAt: new Date().toISOString(),
      }
      db.messages.push(created)
      return created
    })
    chatListeners.get(meetingId)?.forEach((listener) => listener(message))
    return message
  },

  subscribe(meetingId, onMessage, onStatus) {
    const initial = loadDb()
    const user = currentUser(initial)
    if (!user || !isMember(initial, meetingId, user.id)) {
      onStatus?.('closed')
      return () => {}
    }
    let active = true
    const seen = new Set(initial.messages.filter((m) => m.meetingId === meetingId).map((m) => m.id))
    const listeners = chatListeners.get(meetingId) ?? new Set<(message: Message) => void>()
    const canRead = (db: MockDatabase) => currentUser(db)?.id === user.id && isMember(db, meetingId, user.id)
    const deliver = (message: Message) => {
      if (!active || message.meetingId !== meetingId || seen.has(message.id)) return
      seen.add(message.id)
      onMessage(message)
    }
    const onLocalMessage = (message: Message) => {
      if (!canRead(loadDb())) return close()
      deliver(message)
    }
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== localStorage ||
          (event.key !== DB_KEY && event.key !== CURRENT_USER_KEY && event.key !== null)) return
      const db = loadDb()
      if (!canRead(db)) return close()
      if (event.key === DB_KEY) db.messages.filter((m) => m.meetingId === meetingId).sort(compareMessages).forEach(deliver)
    }
    const close = () => {
      if (!active) return
      active = false
      listeners.delete(onLocalMessage)
      if (listeners.size === 0) chatListeners.delete(meetingId)
      window.removeEventListener('storage', onStorage)
      onStatus?.('closed')
    }
    listeners.add(onLocalMessage)
    chatListeners.set(meetingId, listeners)
    window.addEventListener('storage', onStorage)
    onStatus?.('live')
    return close
  },
}

// ---------------------------------------------------------------- Analytics

/** 이벤트·모임·신청 데이터로 익명 집계 (Supabase RPC get_analytics_summary 와 같은 형태) */
function summarize(db: Pick<MockDatabase, 'events' | 'meetings' | 'participants' | 'messages'>): AnalyticsSummary {
  const eventCounts = Object.fromEntries(ANALYTICS_EVENT_NAMES.map((name) => [name, 0])) as Record<
    AnalyticsEventName,
    number
  >
  db.events.forEach((e) => {
    eventCounts[e.eventName] += 1
  })
  const active = db.participants.filter((p) => p.status !== 'CANCELLED')
  const categoryStats = MENU_CATEGORIES.map((menuCategory) => {
    const ids = new Set(db.meetings.filter((m) => m.menuCategory === menuCategory).map((m) => m.id))
    return {
      menuCategory,
      meetingCount: ids.size,
      joinCount: active.filter((p) => ids.has(p.meetingId)).length,
    }
  }).filter((stat) => stat.meetingCount > 0)
  const confirmedIds = new Set(db.participants.filter((p) => p.status === 'CONFIRMED').map((p) => p.meetingId))
  const chattedIds = new Set(db.messages.map((m) => m.meetingId).filter((id) => confirmedIds.has(id)))
  const sessionsBy = (event: AnalyticsEventName) =>
    new Set(db.events.filter((e) => e.eventName === event).map((e) => e.sessionId))
  const funnelSessions = ANALYTICS_FUNNEL.map((event, index) => {
    const current = sessionsBy(event)
    const previous = index > 0 ? sessionsBy(ANALYTICS_FUNNEL[index - 1]) : current
    return { event, sessions: current.size, fromPrevious: [...current].filter((id) => previous.has(id)).length }
  })
  return {
    eventCounts,
    funnelSessions,
    totalMeetings: db.meetings.length,
    activeJoinRequests: active.length,
    categoryStats,
    confirmedMatches: confirmedIds.size,
    chattedConfirmedMatches: chattedIds.size,
  }
}

const mockAnalytics: AnalyticsRepository = {
  async track(eventName, properties = {}, userId = null) {
    try {
      mutate((db) => {
        db.events.push({
          id: `event-${crypto.randomUUID()}`,
          userId,
          sessionId: getSessionId(),
          eventName,
          properties,
          createdAt: new Date().toISOString(),
        })
      })
    } catch {
      // 이벤트 기록 실패는 화면 동작을 막지 않음
    }
  },

  async getSummary() {
    await delay()
    return summarize(loadDb())
  },
}

export function createMockRepositories(): Repositories {
  return {
    mode: 'mock',
    auth: mockAuth,
    meetings: mockMeetings,
    chat: mockChat,
    analytics: mockAnalytics,
  }
}
