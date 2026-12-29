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
  type Inquiry,
  type Meeting,
  type MeetingDraft,
  type MeetingFilter,
  type MeetingParticipant,
  type Message,
  type Profile,
  type PromotionStatus,
  type RestaurantPromotion,
} from '../types/domain'
import type {
  AnalyticsRepository,
  AuthRepository,
  ChatRepository,
  MeetingRepository,
  PartnersRepository,
  Repositories,
  SupportRepository,
} from '../services/types'
import { getSessionId } from '../services/session'
import { DEFAULT_PROMOTION_GUIDE, promotionToday } from '../features/partners/promotionMeeting'
import { parseMeetingLocationPin, sameMeetingLocationPin, validateMeetingLocationPin } from '../features/meetings/meetingLocationPin'
import { findRegionByCode, findRegionByName, regionNameVariants } from '../features/regions/regionCatalog'
import { isMenuPhotoPath, isMenuPhotoMockUrl, menuPhotoMockUrl, menuNameValue, newMenuPhotoPath, readMenuPhoto } from '../features/meetings/menuPhotoImage'
import { demoHostPortrait } from '../features/auth/demo/demoPortraits'
import { avatarMockDataUrl, isAvatarMockDataUrl, isAvatarPathForUser, newAvatarPath, readAvatarBlob } from '../features/auth/profileAvatarData'
import {
  createSeedDatabase,
  DEMO_USER_ID,
  type MockDatabase,
  type StoredInquiry,
  type StoredMeeting,
  type StoredPromotion,
} from './seedData'

const DB_KEY = 'ieum.mock.db.v1'
const CURRENT_USER_KEY = 'ieum.mock.currentUserId'
/** 로딩 상태를 화면에서 확인할 수 있도록 약간의 지연 */
const LATENCY_MS = 150

const delay = () => new Promise<void>((resolve) => setTimeout(resolve, LATENCY_MS))

function loadDb(): MockDatabase {
  const raw = localStorage.getItem(DB_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<MockDatabase>
      if (parsed.version === 1 && Array.isArray(parsed.users) && Array.isArray(parsed.meetings)) {
        let dirty = parsed.users.some((u) => 'password' in u)
        if (!Array.isArray(parsed.inquiries) || !Array.isArray(parsed.promotions)) {
          const seeded = createSeedDatabase()
          parsed.inquiries ??= seeded.inquiries
          parsed.promotions ??= seeded.promotions
          dirty = true
        }
        const normalized = parsed as MockDatabase
        for (const profile of normalized.profiles) {
          if ((profile.avatarPath != null || profile.avatarUrl != null) &&
              !(isAvatarPathForUser(profile.avatarPath, profile.id) && isAvatarMockDataUrl(profile.avatarUrl))) {
            profile.avatarPath = null
            profile.avatarUrl = null
            dirty = true
          }
          if ('avatarCleanupWarning' in profile) {
            delete profile.avatarCleanupWarning
            dirty = true
          }
        }
        for (const meeting of normalized.meetings) {
          if ((meeting.menuPhotoPath != null || meeting.menuPhotoUrl != null) &&
              !(isMenuPhotoPath(meeting.menuPhotoPath, meeting.hostId, meeting.id) && isMenuPhotoMockUrl(meeting.menuPhotoUrl))) {
            meeting.menuPhotoPath = null
            meeting.menuPhotoUrl = null
            dirty = true
          }
          // Legacy text is safe to retain; discard any invalid stored pin
          // rather than keeping malformed/raw provider metadata in storage.
          if (meeting.locationPin != null && !parseMeetingLocationPin(meeting.locationPin)) {
            meeting.locationPin = null
            dirty = true
          }
        }
        // 예전 버전이 저장해 둔 비밀번호가 남아 있거나 Phase 2 컬렉션이 없으면 보강합니다.
        if (dirty) saveDb(normalized)
        return normalized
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
  try { localStorage.setItem(DB_KEY, JSON.stringify({ ...db, users })) }
  catch (error) {
    if (error instanceof DOMException && (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
      throw new Error('브라우저 데모 저장 공간이 부족해요. 기존 사진을 줄이거나 새 사진 없이 저장해 주세요.', { cause: error })
    }
    throw error
  }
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
  return { ...meeting, locationPin: parseMeetingLocationPin(meeting.locationPin), status: effectiveStatus(meeting), confirmedCount: confirmedCount(db, meeting.id) }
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
  if (filter.location) {
    const selected = findRegionByName(filter.location)
    const location = meeting.location.trim()
    if (selected) {
      if (meeting.regionCode !== selected.code && !regionNameVariants(selected).some(name => location === name || location.startsWith(name + ' '))) return false
    } else if (!location.includes(filter.location.trim())) return false
  }
  if (filter.date && toLocalDate(meeting.meetAt) !== filter.date) return false
  if (filter.query) {
    const q = filter.query.trim().toLowerCase()
    const hay = `${meeting.title} ${meeting.description} ${meeting.menuCategory} ${meeting.menuName ?? ''} ${meeting.location}`.toLowerCase()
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
    const profile = loadDb().profiles.find((p) => p.id === userId)
    return profile ? {
      ...profile,
      avatarPath: profile.avatarPath ?? null,
      avatarUrl: profile.avatarUrl ?? null,
      demoHostPortraitUrl: demoHostPortrait(profile),
    } : null
  },

  async getNicknames(userIds) {
    await delay()
    const ids = new Set(userIds)
    return Object.fromEntries(loadDb().profiles.filter((p) => ids.has(p.id)).map((p) => [p.id, p.nickname]))
  },

  async updateProfile(userId, update) {
    await delay()
    return mutate((db) => {
      if (currentUser(db)?.id !== userId) throw new Error('본인의 프로필만 수정할 수 있어요.')
      const profile = db.profiles.find((p) => p.id === userId)
      if (!profile) throw new Error('프로필을 찾을 수 없어요.')
      if (update.nickname !== undefined) profile.nickname = update.nickname
      if (update.bio !== undefined) profile.bio = update.bio
      if (update.preferredCategories !== undefined) profile.preferredCategories = update.preferredCategories
      if (update.preferredArea !== undefined) profile.preferredArea = update.preferredArea
      return { ...profile } satisfies Profile
    })
  },

  async updateAvatar(userId, blob) {
    await delay()
    if (currentUser(loadDb())?.id !== userId) throw new Error('본인의 프로필 사진만 저장할 수 있어요.')
    const dataUrl = avatarMockDataUrl(await readAvatarBlob(blob))
    return mutate((db) => {
      if (currentUser(db)?.id !== userId) throw new Error('로그인 계정이 변경되었어요.')
      const profile = db.profiles.find((p) => p.id === userId)
      if (!profile) throw new Error('프로필을 찾을 수 없어요.')
      const otherBytes = db.profiles.reduce((n, p) => n + (p.id === userId ? 0 : p.avatarUrl?.length ?? 0), 0)
      if (otherBytes + dataUrl.length > 2_750_000) throw new Error('체험 사진 저장 공간이 부족해요.')
      profile.avatarPath = newAvatarPath(userId)
      profile.avatarUrl = dataUrl
      return { ...profile }
    })
  },

  async removeAvatar(userId) {
    await delay()
    return mutate((db) => {
      if (currentUser(db)?.id !== userId) throw new Error('본인의 프로필 사진만 삭제할 수 있어요.')
      const profile = db.profiles.find((p) => p.id === userId)
      if (!profile) throw new Error('프로필을 찾을 수 없어요.')
      profile.avatarPath = null
      profile.avatarUrl = null
      return { ...profile }
    })
  },

}

// ---------------------------------------------------------------- Meetings

/** Match the real adapter's allowlist; do not copy arbitrary client fields. */
function meetingDraftFields(draft: MeetingDraft) {
  if (draft.regionCode !== undefined) {
    const region = draft.regionCode && findRegionByCode(draft.regionCode)
    if (!region || !draft.location.startsWith(region.name + ' · ') || !draft.location.slice(region.name.length + 3).trim()) {
      throw new Error('목록에서 지역을 선택하고 상세 장소를 적어 주세요.')
    }
  }
  return {
    ...(draft.regionCode === undefined ? {} : { regionCode: draft.regionCode }),
    ...(draft.menuName === undefined ? {} : { menuName: menuNameValue(draft.menuName) }),
    title: draft.title,
    menuCategory: draft.menuCategory,
    location: draft.location,
    meetAt: draft.meetAt,
    maxParticipants: draft.maxParticipants,
    description: draft.description,
    estimatedCost: draft.estimatedCost ?? null,
  }
}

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
    const url = draft.menuPhoto ? menuPhotoMockUrl(await readMenuPhoto(draft.menuPhoto)) : null
    const id = 'meeting-' + crypto.randomUUID()
    return mutate((db) => {
      if (currentUser(db)?.id !== hostId) throw new Error('본인만 모임을 만들 수 있어요.')
      const meeting: StoredMeeting = {
        ...meetingDraftFields(draft),
        locationPin: validateMeetingLocationPin(draft.locationPin),
        id,
        ...(url ? { menuPhotoPath: newMenuPhotoPath(hostId, id), menuPhotoUrl: url } : {}),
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
    const photo = draft.menuPhoto
    const url = photo ? menuPhotoMockUrl(await readMenuPhoto(photo)) : null
    return mutate((db) => {
      const meeting = db.meetings.find((m) => m.id === id)
      if (!meeting) throw new Error('모임을 찾을 수 없어요.')
      if (currentUser(db)?.id !== meeting.hostId) throw new Error('모임 호스트만 수정할 수 있어요.')
      if (draft.maxParticipants !== meeting.maxParticipants && draft.maxParticipants < confirmedCount(db, id) + 1) {
        throw new Error('이미 확정된 인원보다 최대 인원을 줄일 수 없어요.')
      }
      // A persisted CLOSED status stays closed, including after rescheduling.
      const oldPin = parseMeetingLocationPin(meeting.locationPin)
      const proposedPin = draft.locationPin === undefined ? oldPin : validateMeetingLocationPin(draft.locationPin)
      const locationPin = draft.location !== meeting.location && sameMeetingLocationPin(proposedPin, oldPin)
        ? null
        : proposedPin
      Object.assign(meeting, meetingDraftFields(draft), { locationPin },
        photo === undefined ? {} : { menuPhotoPath: url ? newMenuPhotoPath(meeting.hostId, id) : null, menuPhotoUrl: url })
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

// ---------------------------------------------------------------- Support (고객 소통 창구)

function nicknameOf(db: MockDatabase, userId: string): string {
  return db.profiles.find((p) => p.id === userId)?.nickname ?? '회원'
}

function isMockAdmin(db: MockDatabase, userId: string, asAdmin?: boolean): boolean {
  if (asAdmin) return true
  return db.profiles.find((p) => p.id === userId)?.role === 'ADMIN'
}

function toInquiry(db: MockDatabase, row: StoredInquiry): Inquiry {
  return { ...row, authorNickname: nicknameOf(db, row.authorId) }
}

function validateInquiryDraft(title: string, content: string): { title: string; content: string } {
  const trimmedTitle = title.trim()
  const trimmedContent = content.trim()
  if (trimmedTitle.length < 2 || trimmedTitle.length > 80) {
    throw new Error('문의 제목은 2~80자 사이로 입력해 주세요.')
  }
  if (trimmedContent.length < 10 || trimmedContent.length > 2000) {
    throw new Error('문의 내용은 10~2,000자 사이로 입력해 주세요.')
  }
  return { title: trimmedTitle, content: trimmedContent }
}

// 관리자 시연은 현재 체험 계정의 글과 다른 작성자의 고정 가상 예시만 사용합니다.
// 다른 이용자가 브라우저에 입력한 실제·임의 문장을 '관리자' 토글로 공개하지 않습니다.
const demoSamples = new Map<string, StoredInquiry[]>()
function getDemoSamples(userId: string) {
  let samples = demoSamples.get(userId)
  if (!samples) {
    samples = createSeedDatabase().inquiries
      .filter((item) => item.authorId !== userId)
      .map((item) => ({ ...item, id: `demo-sample-${item.id}` }))
    demoSamples.set(userId, samples)
  }
  return samples
}

function assertExpectedUser(user: AuthUser | null, expectedUserId?: string) {
  if (expectedUserId && user?.id !== expectedUserId) {
    throw new Error('로그인 계정이 바뀌었어요. 다시 시도해 주세요.')
  }
}

const mockSupport: SupportRepository = {
  async list(options) {
    await delay()
    const db = loadDb()
    const user = currentUser(db)
    if (!user) throw new Error('로그인 후 문의를 확인할 수 있어요.')
    const admin = isMockAdmin(db, user.id, options?.asAdmin)
    const own = db.inquiries.filter((item) => item.authorId === user.id)
    return [...own, ...(admin ? getDemoSamples(user.id) : [])]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .map((item) => toInquiry(db, item))
  },

  async create(draft, scope) {
    await delay()
    const clean = validateInquiryDraft(draft.title, draft.content)
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 문의를 등록할 수 있어요.')
      const now = new Date().toISOString()
      const created: StoredInquiry = {
        id: `inq-${crypto.randomUUID()}`,
        authorId: user.id,
        category: draft.category,
        title: clean.title,
        content: clean.content,
        status: 'RECEIVED',
        adminReply: null,
        repliedAt: null,
        createdAt: now,
        updatedAt: now,
      }
      db.inquiries.unshift(created)
      return toInquiry(db, created)
    })
  },

  async update(id, draft, scope) {
    await delay()
    const clean = validateInquiryDraft(draft.title, draft.content)
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 문의를 수정할 수 있어요.')
      const target = db.inquiries.find((item) => item.id === id)
      if (!target) throw new Error('문의를 찾을 수 없어요.')
      if (target.authorId !== user.id) throw new Error('본인이 작성한 문의만 수정할 수 있어요.')
      if (target.status !== 'RECEIVED' || target.adminReply !== null) {
        throw new Error('검토 중이거나 답변 완료된 문의는 수정할 수 없어요.')
      }
      target.category = draft.category
      target.title = clean.title
      target.content = clean.content
      target.updatedAt = new Date().toISOString()
      return toInquiry(db, target)
    })
  },

  async reply(id, status, adminReply, options) {
    await delay()
    const trimmedReply = adminReply?.trim() || null
    if (trimmedReply && trimmedReply.length > 2000) {
      throw new Error('답변은 2,000자 이하로 입력해 주세요.')
    }
    if (status === 'ANSWERED' && !trimmedReply) {
      throw new Error('답변 완료로 변경하려면 답변 내용을 입력해 주세요.')
    }
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, options?.expectedUserId)
      if (!user || !isMockAdmin(db, user.id, options?.asAdmin)) {
        throw new Error('관리자만 답변을 등록하거나 상태를 변경할 수 있어요.')
      }
      const target = db.inquiries.find((item) => item.id === id && item.authorId === user.id)
        ?? getDemoSamples(user.id).find((item) => item.id === id)
      if (!target) throw new Error('시연할 수 있는 문의를 찾을 수 없어요.')
      const now = new Date().toISOString()
      target.status = status
      target.adminReply = trimmedReply
      target.repliedAt = trimmedReply ? now : null
      target.updatedAt = now
      return toInquiry(db, target)
    })
  },
}

// ---------------------------------------------------------------- Partners (식당 홍보)

function todayLocalKey(): string {
  return promotionToday()
}

function effectivePromotionStatus(promo: StoredPromotion): PromotionStatus {
  if (promo.status === 'CLOSED' || promo.validUntil < todayLocalKey()) return 'CLOSED'
  return 'ACTIVE'
}

function toPromotion(db: MockDatabase, row: StoredPromotion): RestaurantPromotion {
  return {
    ...row,
    status: effectivePromotionStatus(row),
    ownerNickname: nicknameOf(db, row.ownerId),
  }
}

function validatePromotionDraft(draft: Omit<StoredPromotion, 'id' | 'ownerId' | 'status' | 'createdAt'>) {
  const restaurantName = draft.restaurantName.trim()
  const region = draft.region.trim()
  const address = draft.address.trim()
  const benefitTitle = draft.benefitTitle.trim()
  const benefitDetail = draft.benefitDetail.trim()
  const usageGuide = draft.usageGuide.trim() || DEFAULT_PROMOTION_GUIDE
  const contactPhone = draft.contactPhone?.trim() || null
  if (!restaurantName || restaurantName.length > 60) throw new Error('식당 이름을 1~60자로 입력해 주세요.')
  if (!region || region.length > 40) throw new Error('지역을 1~40자로 입력해 주세요.')
  if (region.includes('·')) throw new Error('지역에는 · 기호를 사용할 수 없어요.')
  if (!address || address.length > 120) throw new Error('상세 주소를 1~120자로 입력해 주세요.')
  if (benefitTitle.length < 2 || benefitTitle.length > 80) throw new Error('혜택 제목을 2~80자로 입력해 주세요.')
  if (benefitDetail.length > 500) throw new Error('혜택 상세 설명은 500자 이하로 입력해 주세요.')
  if (!Number.isInteger(draft.minParticipants) || draft.minParticipants < 2 || draft.minParticipants > 10) {
    throw new Error('최소 방문 인원은 2~10명 사이의 정수로 입력해 주세요.')
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.validUntil)) throw new Error('유효기간을 올바르게 선택해 주세요.')
  return {
    ...draft,
    restaurantName,
    region,
    address,
    benefitTitle,
    benefitDetail,
    usageGuide,
    contactPhone,
  }
}

const mockPartners: PartnersRepository = {
  async list(filter = {}) {
    await delay()
    const db = loadDb()
    const regionQuery = filter.region?.trim().toLowerCase() ?? ''
    const user = currentUser(db)
    const admin = Boolean(user && isMockAdmin(db, user.id))
    return db.promotions
      .map((item) => toPromotion(db, item))
      .filter((item) => {
        if (filter.menuCategory && item.menuCategory !== filter.menuCategory) return false
        if (filter.benefitType && item.benefitType !== filter.benefitType) return false
        if (item.status !== 'ACTIVE' && (filter.activeOnly || (!admin && item.ownerId !== user?.id))) return false
        if (regionQuery) {
          const hay = `${item.region} ${item.address} ${item.restaurantName} ${item.benefitTitle}`.toLowerCase()
          if (!hay.includes(regionQuery)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1
        return Date.parse(b.createdAt) - Date.parse(a.createdAt)
      })
  },

  async create(draft, scope) {
    await delay()
    const clean = validatePromotionDraft(draft)
    if (clean.validUntil < todayLocalKey()) {
      throw new Error('유효기간은 오늘 이후 날짜로 선택해 주세요.')
    }
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 식당 홍보를 등록할 수 있어요.')
      const created: StoredPromotion = {
        ...clean,
        id: `promo-${crypto.randomUUID()}`,
        ownerId: user.id,
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
      }
      db.promotions.unshift(created)
      return toPromotion(db, created)
    })
  },

  async update(id, draft, scope) {
    await delay()
    const clean = validatePromotionDraft(draft)
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 수정할 수 있어요.')
      const target = db.promotions.find((item) => item.id === id)
      if (!target) throw new Error('홍보 글을 찾을 수 없어요.')
      if (target.ownerId !== user.id && !isMockAdmin(db, user.id)) {
        throw new Error('본인이 등록한 홍보 글만 수정할 수 있어요.')
      }
      Object.assign(target, clean)
      return toPromotion(db, target)
    })
  },

  async setStatus(id, status, scope) {
    await delay()
    return mutate((db) => {
      const user = currentUser(db)
      assertExpectedUser(user, scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 상태를 변경할 수 있어요.')
      const target = db.promotions.find((item) => item.id === id)
      if (!target) throw new Error('홍보 글을 찾을 수 없어요.')
      if (target.ownerId !== user.id && !isMockAdmin(db, user.id)) {
        throw new Error('본인이 등록한 홍보 글만 마감하거나 다시 열 수 있어요.')
      }
      if (status === 'ACTIVE' && target.validUntil < todayLocalKey()) {
        throw new Error('유효기간이 지난 홍보는 기간을 갱신한 뒤 재개해 주세요.')
      }
      target.status = status
      return toPromotion(db, target)
    })
  },
}

export function createMockRepositories(): Repositories {
  return {
    mode: 'mock',
    auth: mockAuth,
    meetings: mockMeetings,
    chat: mockChat,
    analytics: mockAnalytics,
    support: mockSupport,
    partners: mockPartners,
  }
}
