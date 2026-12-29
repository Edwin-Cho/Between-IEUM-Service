import { DEFAULT_PROMOTION_GUIDE, promotionToday } from '../../features/partners/promotionMeeting'
import { parseMeetingLocationPin, validateMeetingLocationPin } from '../../features/meetings/meetingLocationPin'
import { isMenuPhotoPath, MENU_PHOTO_BUCKET, menuNameValue, newMenuPhotoPath, readMenuPhoto } from '../../features/meetings/menuPhotoImage'
import { AVATAR_BUCKET, isAvatarPathForUser, isRealAvatarOwner, newAvatarPath, readAvatarBlob } from '../../features/auth/profileAvatarData'
/**
 * Supabase Repository — supabase/migrations/001_init.sql 의 5개 테이블 대응 어댑터
 * DB(snake_case) ↔ 도메인 타입(camelCase) 변환과 한국어 오류 메시지를 담당합니다.
 * 권한 검사는 Supabase RLS 정책이 최종 책임을 집니다.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { findRegionByName, regionNameVariants } from '../../features/regions/regionCatalog'
import type {
  AnalyticsSummary,
  AuthUser,
  Inquiry,
  InquiryCategory,
  InquiryStatus,
  Meeting,
  MeetingDraft,
  MeetingParticipant,
  MeetingStatus,
  MenuCategory,
  Message,
  ParticipantStatus,
  Profile,
  PromotionBenefitType,
  PromotionStatus,
  RestaurantPromotion,
  UserRole,
} from '../../types/domain'
import type {
  AnalyticsRepository,
  AuthRepository,
  ChatRepository,
  MeetingRepository,
  PartnersRepository,
  Repositories,
  SupportRepository,
} from '../types'
import { getSessionId } from '../session'

interface ProfileRow {
  id: string
  nickname: string
  bio: string
  preferred_categories: MenuCategory[]
  preferred_area: string
  trust_score: number
  role?: UserRole
  avatar_path?: string | null
  created_at: string
}

interface InquiryRow {
  id: string
  author_id: string
  category: InquiryCategory
  title: string
  content: string
  status: InquiryStatus
  admin_reply: string | null
  replied_at: string | null
  created_at: string
  updated_at: string
}

interface PromotionRow {
  id: string
  owner_id: string
  restaurant_name: string
  menu_category: MenuCategory
  region: string
  address: string
  benefit_type: PromotionBenefitType
  benefit_title: string
  benefit_detail: string
  min_participants: number
  valid_until: string
  usage_guide: string
  contact_phone: string | null
  status: PromotionStatus
  created_at: string
}

interface MeetingRow {
  id: string
  host_id: string
  title: string
  menu_category: MenuCategory
  location: string
  menu_name?: string | null
  menu_photo_path?: string | null
  region_code?: string | null
  location_pin?: unknown
  meet_at: string
  max_participants: number
  status: MeetingStatus
  description: string
  estimated_cost: number | null
  created_at: string
}

interface ParticipantRow {
  id: string
  meeting_id: string
  user_id: string
  status: ParticipantStatus
  joined_at: string
}

interface MessageRow {
  id: string
  meeting_id: string
  sender_id: string
  content: string
  created_at: string
}

interface DbError {
  code?: string
  message: string
}

const toProfile = (r: ProfileRow): Profile => ({
  id: r.id,
  nickname: r.nickname,
  bio: r.bio,
  preferredCategories: r.preferred_categories,
  preferredArea: r.preferred_area,
  trustScore: r.trust_score,
  role: r.role ?? 'USER',
  createdAt: r.created_at,
})

function todayLocalDate(): string {
  return promotionToday()
}

const toInquiry = (r: InquiryRow, nickname: string): Inquiry => ({
  id: r.id,
  authorId: r.author_id,
  authorNickname: nickname,
  category: r.category,
  title: r.title,
  content: r.content,
  status: r.status,
  adminReply: r.admin_reply,
  repliedAt: r.replied_at,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
})

const toPromotion = (r: PromotionRow, nickname: string): RestaurantPromotion => ({
  id: r.id,
  ownerId: r.owner_id,
  ownerNickname: nickname,
  restaurantName: r.restaurant_name,
  menuCategory: r.menu_category,
  region: r.region,
  address: r.address,
  benefitType: r.benefit_type,
  benefitTitle: r.benefit_title,
  benefitDetail: r.benefit_detail,
  minParticipants: r.min_participants,
  validUntil: r.valid_until,
  usageGuide: r.usage_guide,
  contactPhone: r.contact_phone,
  status: r.status === 'CLOSED' || r.valid_until < todayLocalDate() ? 'CLOSED' : 'ACTIVE',
  createdAt: r.created_at,
})

const toMeeting = (r: MeetingRow, confirmedCount: number): Meeting => {
  const status: MeetingStatus =
    r.status === 'CLOSED' || Date.parse(r.meet_at) <= Date.now() ? 'CLOSED' : r.status
  return {
    id: r.id,
    hostId: r.host_id,
    title: r.title,
    menuCategory: r.menu_category,
    menuName: r.menu_name ?? null,
    regionCode: r.region_code ?? null,
    location: r.location,
    locationPin: parseMeetingLocationPin(r.location_pin),
    meetAt: r.meet_at,
    maxParticipants: r.max_participants,
    status,
    description: r.description,
    estimatedCost: r.estimated_cost ?? null,
    createdAt: r.created_at,
    confirmedCount,
  }
}

const toParticipant = (r: ParticipantRow): MeetingParticipant => ({
  id: r.id,
  meetingId: r.meeting_id,
  userId: r.user_id,
  status: r.status,
  joinedAt: r.joined_at,
})

const toMessage = (r: MessageRow): Message => ({
  id: r.id,
  meetingId: r.meeting_id,
  senderId: r.sender_id,
  content: r.content,
  createdAt: r.created_at,
})

const toDraftRow = (d: MeetingDraft) => ({
  title: d.title,
  menu_category: d.menuCategory,
  ...(d.menuName === undefined ? {} : { menu_name: menuNameValue(d.menuName) }),
  ...(d.regionCode === undefined ? {} : { region_code: d.regionCode }),
  location: d.location,
  ...(d.locationPin === undefined ? {} : { location_pin: validateMeetingLocationPin(d.locationPin) }),
  meet_at: d.meetAt,
  max_participants: d.maxParticipants,
  description: d.description,
  estimated_cost: d.estimatedCost ?? null,
})

/** Supabase/PostgREST 오류를 사용자용 한국어 메시지로 변환 */
function fail(error: DbError, fallback: string): never {
  if (['42703', 'PGRST204'].includes(error.code ?? '') && /menu_photo_path|menu_name|region_code/i.test(error.message)) {
    throw new Error('모임 설정이 아직 준비되지 않았어요. 운영자에게 데이터베이스 업데이트를 요청해 주세요.')
  }
  if (error.code === '23505') throw new Error('이미 신청한 모임이에요.')
  if (error.code === '42501') throw new Error('이 작업을 할 권한이 없어요.')
  if (error.code === 'P0001') throw new Error(error.message) // SQL 트리거의 한국어 오류
  throw new Error(fallback)
}

function authMessage(message: string): string {
  if (/invalid login credentials/i.test(message)) return '이메일 또는 비밀번호가 올바르지 않아요.'
  if (/already registered/i.test(message)) return '이미 가입된 이메일이에요.'
  if (/password/i.test(message)) return '비밀번호는 6자 이상이어야 해요.'
  if (/email not confirmed/i.test(message)) return '이메일 인증을 완료한 뒤 로그인해 주세요.'
  return '로그인 처리 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}

/** 날짜(YYYY-MM-DD, 로컬 시간)의 시작·끝을 ISO 로 */
function dayRange(date: string): [string, string] {
  const start = new Date(`${date}T00:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return [start.toISOString(), end.toISOString()]
}

/** PostgREST or/ilike 필터에 넣을 수 있도록 특수문자 제거 */
const sanitize = (text: string) => text.replace(/[%,()*\\]/g, ' ').trim()

// Bound PostgREST GET URL length and confirmed-count result rows (at most 9 guests per room).
function idBatches(ids: string[], size = 75): string[][] {
  const unique = [...new Set(ids)]
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size))
  return batches
}

export function createSupabaseRepositories(client: SupabaseClient): Repositories {
  function meetingWithPhoto(row: MeetingRow, count: number): Meeting {
    const value = toMeeting(row, count)
    const key = row.menu_photo_path
    if (!isRealAvatarOwner(row.host_id) || !isRealAvatarOwner(row.id) || !isMenuPhotoPath(key, row.host_id, row.id)) {
      return { ...value, menuPhotoPath: null, menuPhotoUrl: null }
    }
    return { ...value, menuPhotoPath: key, menuPhotoUrl: client.storage.from(MENU_PHOTO_BUCKET).getPublicUrl(key).data.publicUrl }
  }
  /** 모임 목록에 확정 참여자 수를 붙임 (쿼리 1회 추가) */
  async function withCounts(rows: MeetingRow[]): Promise<Meeting[]> {
    if (rows.length === 0) return []
    const counts = new Map<string, number>()
    for (const ids of idBatches(rows.map((r) => r.id))) {
      const { data, error } = await client
        .from('meeting_participants')
        .select('meeting_id')
        .eq('status', 'CONFIRMED')
        .in('meeting_id', ids)
      if (error) fail(error, '참여 인원을 불러오지 못했어요.')
      for (const p of data as Pick<ParticipantRow, 'meeting_id'>[]) {
        counts.set(p.meeting_id, (counts.get(p.meeting_id) ?? 0) + 1)
      }
    }
    return rows.map((r) => meetingWithPhoto(r, counts.get(r.id) ?? 0))
  }

  function profileWithAvatar(row: ProfileRow): Profile {
    const profile = toProfile(row)
    const path = row.avatar_path
    if (!isRealAvatarOwner(row.id) || !isAvatarPathForUser(path, row.id)) {
      return { ...profile, avatarPath: null, avatarUrl: null }
    }
    const { data } = client.storage.from(AVATAR_BUCKET).getPublicUrl(path)
    return { ...profile, avatarPath: path, avatarUrl: data.publicUrl }
  }

  async function requireAvatarOwner(userId: string): Promise<void> {
    if (!isRealAvatarOwner(userId)) throw new Error('프로필 계정 정보가 올바르지 않아요.')
    const { data, error } = await client.auth.getUser()
    if (error || data.user?.id !== userId) throw new Error('본인의 프로필 사진만 변경할 수 있어요.')
  }

  async function readOwnedProfile(userId: string): Promise<ProfileRow> {
    await requireAvatarOwner(userId)
    const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle()
    if (error || !data || data.id !== userId) throw new Error('프로필을 확인하지 못했어요.')
    return data as ProfileRow
  }

  /** Confirm outcome before deleting a potentially linked object. */
  class AvatarLinkUncertainError extends Error {}

  async function saveAvatarLink(userId: string, previous: ProfileRow, path: string | null): Promise<ProfileRow> {
    try {
      await requireAvatarOwner(userId)
      // Compare-and-set: a stale concurrent upload cannot overwrite a newer
      // path or later delete the newer file while cleaning up.
      let update = client.from('profiles').update({ avatar_path: path }).eq('id', userId)
      update = previous.avatar_path == null
        ? update.is('avatar_path', null)
        : update.eq('avatar_path', previous.avatar_path)
      const { data, error } = await update.select().maybeSingle()
      if (!error && data && data.id === userId && (data.avatar_path ?? null) === path) return data as ProfileRow
    } catch {
      // Network failure might happen after PostgREST committed.
    }
    let actual: ProfileRow
    try { actual = await readOwnedProfile(userId) }
    catch {
      throw new AvatarLinkUncertainError('사진의 저장 또는 삭제 여부를 확인하지 못했어요. 새로고침해 주세요. 공개 파일이 남아 있을 수 있어요.')
    }
    if ((actual.avatar_path ?? null) === path) return actual
    throw new Error('프로필 사진 변경이 완료되지 않았어요. 새로고침한 뒤 다시 시도해 주세요.')
  }

  async function removeAvatarObject(userId: string, path: string): Promise<boolean> {
    if (!isAvatarPathForUser(path, userId)) return false
    try {
      const current = await readOwnedProfile(userId)
      if (current.avatar_path === path) return false
      await requireAvatarOwner(userId)
      const bucket = client.storage.from(AVATAR_BUCKET)
      // Idempotent cleanup; verify absence, not merely a successful remove call.
      try { await bucket.remove([path]) } catch { /* check existence below */ }
      await requireAvatarOwner(userId)
      const exists = await bucket.exists(path)
      await requireAvatarOwner(userId)
      return exists.data === false
    } catch { return false }
  }

  async function cleanupPreviousAvatar(userId: string, previous: ProfileRow, current: ProfileRow): Promise<Profile> {
    const profile = profileWithAvatar(current)
    const old = previous.avatar_path
    if (!old || old === current.avatar_path) return profile
    const removed = isAvatarPathForUser(old, userId) && await removeAvatarObject(userId, old)
    return removed ? profile : {
      ...profile,
      avatarCleanupWarning: '프로필 사진은 변경됐지만 이전 공개 파일의 삭제를 확인하지 못했어요. 기존 링크로 사진에 접근할 수 있을 수 있어요.',
    }
  }


  const auth: AuthRepository = {
    async getCurrentUser() {
      const { data } = await client.auth.getUser()
      return data.user ? { id: data.user.id, email: data.user.email ?? '' } : null
    },

    async signUp(email, password, nickname) {
      const { data, error } = await client.auth.signUp({
        email: email.trim(),
        password,
        options: { data: { nickname: nickname.trim() } }, // handle_new_user 트리거가 profiles 생성
      })
      if (error || !data.user) throw new Error(authMessage(error?.message ?? ''))
      if (!data.session) {
        throw new Error('가입 확인 메일을 보냈어요. 메일함에서 인증을 마친 뒤 로그인해 주세요.')
      }
      return { id: data.user.id, email: data.user.email ?? email }
    },

    async signIn(email, password) {
      const { data, error } = await client.auth.signInWithPassword({ email: email.trim(), password })
      if (error || !data.user) throw new Error(authMessage(error?.message ?? ''))
      return { id: data.user.id, email: data.user.email ?? email }
    },

    async signInDemo() {
      throw new Error('데모 체험은 Mock 모드에서만 지원해요. 이메일로 로그인해 주세요.')
    },

    async signOut() {
      const { error } = await client.auth.signOut()
      if (error) fail(error, '로그아웃하지 못했어요.')
      // 공용 브라우저에 작성 중이던 초안이 남지 않게 (Mock 과 같은 동작)
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i)
        if (key?.startsWith('ieum.draft.')) sessionStorage.removeItem(key)
      }
    },

    onAuthChange(callback) {
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        const user: AuthUser | null = session?.user
          ? { id: session.user.id, email: session.user.email ?? '' }
          : null
        callback(user)
      })
      return () => data.subscription.unsubscribe()
    },

    async getProfile(userId) {
      const { data, error } = await client.from('profiles').select('*').eq('id', userId).maybeSingle()
      if (error) fail(error, '프로필을 불러오지 못했어요.')
      return data ? profileWithAvatar(data as ProfileRow) : null
    },

    async getNicknames(userIds) {
      const entries: [string, string][] = []
      for (const ids of idBatches(userIds)) {
        const { data, error } = await client.from('profiles').select('id,nickname').in('id', ids)
        if (error) fail(error, '프로필을 불러오지 못했어요.')
        for (const p of data as Pick<ProfileRow, 'id' | 'nickname'>[]) entries.push([p.id, p.nickname])
      }
      return Object.fromEntries(entries)
    },

    async updateProfile(userId, update) {
      const row: Partial<ProfileRow> = {}
      if (update.nickname !== undefined) row.nickname = update.nickname
      if (update.bio !== undefined) row.bio = update.bio
      if (update.preferredCategories !== undefined) row.preferred_categories = update.preferredCategories
      if (update.preferredArea !== undefined) row.preferred_area = update.preferredArea
      const { data, error } = await client.from('profiles').update(row).eq('id', userId).select().single()
      if (error) fail(error, '프로필을 저장하지 못했어요.')
      return profileWithAvatar(data as ProfileRow)
    },

    async updateAvatar(userId, blob) {
      const previous = await readOwnedProfile(userId)
      await readAvatarBlob(blob)
      await requireAvatarOwner(userId)
      const path = newAvatarPath(userId)
      const bucket = client.storage.from(AVATAR_BUCKET)
      try {
        const { error } = await bucket.upload(path, blob, {
          contentType: 'image/webp', cacheControl: '60', upsert: false,
        })
        if (error) throw error
      } catch (uploadError) {
        // A known collision is not our uploaded file; do not delete it.
        const issue = uploadError as { statusCode?: string | number; status?: string | number; code?: string } | null
        if (String(issue?.statusCode ?? issue?.status) === '409' || issue?.code === 'Duplicate') {
          throw new Error('사진 저장 경로가 겹쳤어요. 다시 시도해 주세요.', { cause: uploadError })
        }
        const removed = await removeAvatarObject(userId, path)
        throw new Error(removed
          ? '프로필 사진을 업로드하지 못했어요.'
          : '사진 업로드 결과를 확인하지 못했어요. 공개 파일이 남아 있을 수 있어요.', { cause: uploadError })
      }

      let current: ProfileRow
      try {
        current = await saveAvatarLink(userId, previous, path)
      } catch (error) {
        if (error instanceof AvatarLinkUncertainError) throw error
        // Reread proved this new key is NOT the current profile reference.
        const removed = await removeAvatarObject(userId, path)
        if (!removed) throw new Error('프로필 사진 저장에 실패했고 새 공개 파일의 삭제도 확인하지 못했어요.', { cause: error })
        throw error
      }
      return cleanupPreviousAvatar(userId, previous, current)
    },

    async removeAvatar(userId) {
      const previous = await readOwnedProfile(userId)
      if (!previous.avatar_path) return profileWithAvatar(previous)
      const current = await saveAvatarLink(userId, previous, null)
      return cleanupPreviousAvatar(userId, previous, current)
    },

  }

  // A public URL is derived only from a validated stored key. No arbitrary URL or
  // raw file is accepted; the Edge ingress rechecks the bounded static raster.
  async function menuOwner(host: string) {
    if (!isRealAvatarOwner(host)) throw new Error('호스트 계정이 올바르지 않아요.')
    const { data, error } = await client.auth.getUser()
    if (error || data.user?.id !== host) throw new Error('모임 호스트만 메뉴 사진을 변경할 수 있어요.')
  }
  async function readMenuRow(id: string): Promise<MeetingRow | null> {
    const { data, error } = await client.from('meetings').select('*').eq('id', id).maybeSingle()
    if (error) throw new Error('모임 저장 상태를 확인하지 못했어요.')
    return data as MeetingRow | null
  }
  async function removeUnlinkedMenu(host: string, id: string, path: string) {
    try {
      if (!isMenuPhotoPath(path, host, id)) return false
      await menuOwner(host)
      const row = await readMenuRow(id)
      if (row && (row.host_id !== host || row.menu_photo_path === path)) return false
      const { data, error } = await client.functions.invoke('meeting-menu-photo', {
        headers: { 'x-photo-action': 'remove', 'x-meeting-id': id, 'x-photo-name': path.split('/')[2] },
      })
      return !error && data?.removed === true
    } catch { return false }
  }
  async function writeMeetingPhoto(id: string, host: string, draft: MeetingDraft, creating: boolean): Promise<Meeting> {
    if (!isRealAvatarOwner(id)) throw new Error('모임 정보가 올바르지 않아요.')
    const fields = toDraftRow(draft)
    await menuOwner(host)
    const previous = creating ? null : await readMenuRow(id)
    if (!creating && (!previous || previous.host_id !== host)) throw new Error('모임 호스트만 메뉴 사진을 변경할 수 있어요.')
    if (previous && !Object.hasOwn(previous, 'menu_photo_path')) throw new Error('모임 사진 저장소 업데이트가 필요해요.')
    const key = draft.menuPhoto ? newMenuPhotoPath(host, id) : null
    if (key && draft.menuPhoto) {
      await readMenuPhoto(draft.menuPhoto)
      // Server blocks direct writes to the public bucket, even for signed-in users.
      let uploaded = false
      let status = 0
      try {
        const { data, error } = await client.functions.invoke('meeting-menu-photo', {
          headers: { 'Content-Type': 'image/webp', 'x-meeting-id': id, 'x-photo-name': key.split('/')[2] },
          body: draft.menuPhoto,
        })
        status = Number(error?.context?.status) || 0
        uploaded = !error && data?.path === key
      } catch { /* upload may have committed before a lost response */ }
      if (!uploaded) {
        // Known rejections happened before upload. Never remove a 409/collision
        // or delete an object of uncertain provenance on a transport failure.
        const rejected: Record<number, string> = {
          400: '사진 저장 요청이 올바르지 않아요.', 401: '메뉴 사진을 올리려면 다시 로그인해 주세요.',
          403: '호스트 권한이나 사진 업로드 한도를 확인해 주세요.',
          404: '운영자가 메뉴 사진 업로드 기능을 먼저 배포해야 해요.',
          409: '사진 저장 경로가 겹쳤어요. 다시 시도해 주세요.',
          413: '메뉴 사진 파일이 너무 커요.', 415: '지원하지 않는 사진 형식이에요.',
          422: '유효한 512×384 WebP 사진을 다시 선택해 주세요.',
        }
        throw new Error((rejected[status] ?? '업로드 상태를 확인하지 못했어요. 공개 파일이 남아 있을 수 있어요.') +
          ' 모집글은 변경되지 않았어요.')
      }
    }
    let saved: MeetingRow | null = null
    let dbError: DbError | null = null
    try {
      await menuOwner(host)
      const patch = { ...fields, menu_photo_path: key }
      const table = client.from('meetings')
      let mutation
      if (creating) mutation = table.insert({ ...patch, id, host_id: host })
      else {
        const q = table.update(patch).eq('id', id).eq('host_id', host)
        mutation = previous?.menu_photo_path ? q.eq('menu_photo_path', previous.menu_photo_path) : q.is('menu_photo_path', null)
      }
      const { data, error } = await mutation.select().maybeSingle()
      dbError = error
      if (!error && data?.id === id && data.host_id === host && data.menu_photo_path === key) saved = data as MeetingRow
    } catch { /* confirm outcome below; never delete a possibly linked upload */ }
    if (!saved) {
      let actual: MeetingRow | null
      try { await menuOwner(host); actual = await readMenuRow(id) }
      catch { throw new Error('저장 여부를 확인하지 못했어요. 다시 작성하지 말고 내 모임에서 먼저 확인해 주세요. 공개 사진이 남을 수 있어요.') }
      // A fresh random non-null key proves this exact write committed. A null
      // key alone does not: two clients could have independently removed it.
      if (key && actual?.host_id === host && actual.menu_photo_path === key) saved = actual
      else {
        if (key && !await removeUnlinkedMenu(host, id, key)) throw new Error('저장에 실패했고 새 공개 사진의 삭제를 확인하지 못했어요.')
        if (dbError) fail(dbError, '모임을 저장하지 못했어요.')
        throw new Error('모임이 변경되었거나 저장 여부를 확인하지 못했어요. 새로고침해 주세요.')
      }
    }
    const result = meetingWithPhoto(saved, 0)
    const oldKey = previous?.menu_photo_path
    if (oldKey && oldKey !== key && !await removeUnlinkedMenu(host, id, oldKey)) {
      result.menuPhotoCleanupWarning = '모임은 저장됐지만 이전 공개 사진 삭제를 확인하지 못했어요.'
    }
    if (!creating) {
      // The write is already committed. Never turn a readback count failure
      // into an invitation to submit/recreate the same meeting.
      try { result.confirmedCount = (await withCounts([saved]))[0].confirmedCount }
      catch { result.menuPhotoCleanupWarning = [result.menuPhotoCleanupWarning, '참여 인원은 새로고침해서 확인해 주세요.'].filter(Boolean).join(' ') }
    }
    return result
  }
  const meetings: MeetingRepository = {
    async list(filter = {}) {
      let query = client.from('meetings').select('*').order('meet_at', { ascending: true })
      if (filter.menuCategory) query = query.eq('menu_category', filter.menuCategory)
      if (filter.status && filter.status !== 'CLOSED') {
        query = query.eq('status', filter.status).gt('meet_at', new Date().toISOString())
      }
      if (filter.location && sanitize(filter.location)) {
        const selected = findRegionByName(filter.location)
        if (selected) {
          // Values come from the verified local catalog only, not raw query text.
          // Include the official code and both prefixes for pre-009 meetings.
          const clauses = regionNameVariants(selected).flatMap(name => {
            const safe = sanitize(name)
            return [`location.eq.${safe}`,`location.ilike.${safe} %`]
          })
          query = query.or([`region_code.eq.${selected.code}`, ...clauses].join(','))
        } else {
          query = query.ilike('location', `%${sanitize(filter.location)}%`)
        }
      }
      if (filter.date) {
        const [start, end] = dayRange(filter.date)
        query = query.gte('meet_at', start).lt('meet_at', end)
      }
      if (filter.query && sanitize(filter.query)) {
        const q = sanitize(filter.query)
        query = query.or(
          `title.ilike.%${q}%,description.ilike.%${q}%,menu_category.ilike.%${q}%,menu_name.ilike.%${q}%,location.ilike.%${q}%`,
        )
      }
      const { data, error } = await query
      if (error) fail(error, '모임 목록을 불러오지 못했어요.')
      const list = await withCounts(data as MeetingRow[])
      return filter.status ? list.filter((m) => m.status === filter.status) : list
    },

    async getById(id) {
      const { data, error } = await client.from('meetings').select('*').eq('id', id).maybeSingle()
      if (error) {
        if (error.code === '22P02') return null // uuid 형식이 아닌 id
        fail(error, '모임 정보를 불러오지 못했어요.')
      }
      if (!data) return null
      const [meeting] = await withCounts([data as MeetingRow])
      return meeting
    },

    async create(hostId, draft) {
      if (draft.menuPhoto != null) return writeMeetingPhoto(crypto.randomUUID(), hostId, draft, true)
      const { data, error } = await client
        .from('meetings')
        .insert({ ...toDraftRow(draft), host_id: hostId })
        .select()
        .single()
      if (error) fail(error, '모집글을 저장하지 못했어요.')
      return meetingWithPhoto(data as MeetingRow, 0)
    },

    async update(id, draft) {
      if (draft.menuPhoto !== undefined) {
        const { data, error } = await client.auth.getUser()
        if (error || !data.user?.id) throw new Error('다시 로그인한 뒤 메뉴 사진을 변경해 주세요.')
        return writeMeetingPhoto(id, data.user.id, draft, false)
      }
      const { data, error } = await client.from('meetings').update(toDraftRow(draft)).eq('id', id).select().single()
      if (error) fail(error, '모집글을 수정하지 못했어요.')
      const [meeting] = await withCounts([data as MeetingRow])
      return meeting
    },

    async listMine(userId) {
      const hostedQuery = client.from('meetings').select('*').eq('host_id', userId).order('meet_at')
      const joinedQuery = client
        .from('meeting_participants')
        .select('meeting_id,status')
        .eq('user_id', userId)
        .neq('status', 'CANCELLED')
      const [hosted, joinedIds] = await Promise.all([hostedQuery, joinedQuery])
      if (hosted.error) fail(hosted.error, '내 모임을 불러오지 못했어요.')
      if (joinedIds.error) fail(joinedIds.error, '참여한 모임을 불러오지 못했어요.')
      const mine = joinedIds.data as Pick<ParticipantRow, 'meeting_id' | 'status'>[]
      const myStatus: Record<string, ParticipantStatus> = Object.fromEntries(mine.map((p) => [p.meeting_id, p.status]))
      const joinedRows: MeetingRow[] = []
      for (const ids of idBatches(mine.map((p) => p.meeting_id))) {
        const { data, error } = await client.from('meetings').select('*').in('id', ids).order('meet_at')
        if (error) fail(error, '참여한 모임을 불러오지 못했어요.')
        joinedRows.push(...(data as MeetingRow[]))
      }
      joinedRows.sort((a, b) => Date.parse(a.meet_at) - Date.parse(b.meet_at) || a.id.localeCompare(b.id))
      const hostedRows = hosted.data as MeetingRow[]
      const all = await withCounts([...hostedRows, ...joinedRows])
      return { hosted: all.slice(0, hostedRows.length), joined: all.slice(hostedRows.length), myStatus }
    },

    async listParticipants(meetingId) {
      const { data, error } = await client
        .from('meeting_participants')
        .select('*')
        .eq('meeting_id', meetingId)
        .order('joined_at')
      if (error) fail(error, '참여자 목록을 불러오지 못했어요.')
      return (data as ParticipantRow[]).map(toParticipant)
    },

    async requestJoin(meetingId, userId) {
      const { data: existing, error: findError } = await client
        .from('meeting_participants')
        .select('*')
        .eq('meeting_id', meetingId)
        .eq('user_id', userId)
        .maybeSingle()
      if (findError) fail(findError, '참여 신청을 처리하지 못했어요.')
      if (existing && (existing as ParticipantRow).status !== 'CANCELLED') {
        throw new Error('이미 신청한 모임이에요.')
      }
      const request = existing
        ? client
            .from('meeting_participants')
            .update({ status: 'PENDING', joined_at: new Date().toISOString() })
            .eq('id', (existing as ParticipantRow).id)
            .eq('status', 'CANCELLED')
        : client.from('meeting_participants').insert({ meeting_id: meetingId, user_id: userId })
      const { data, error } = await request.select().single()
      if (error) fail(error, '참여 신청을 처리하지 못했어요.')
      return toParticipant(data as ParticipantRow)
    },

    async cancelJoin(meetingId, userId) {
      const { data, error } = await client
        .from('meeting_participants')
        .update({ status: 'CANCELLED' })
        .eq('meeting_id', meetingId)
        .eq('user_id', userId)
        .neq('status', 'CANCELLED')
        .select('id')
        .maybeSingle()
      if (error) fail(error, '신청을 취소하지 못했어요.')
      if (!data) throw new Error('취소할 신청이 없어요. 목록을 다시 확인해 주세요.')
    },

    async setParticipantStatus(participantId, status, expectedJoinedAt) {
      if (status !== 'CONFIRMED' && status !== 'CANCELLED') {
        throw new Error('잘못된 신청 상태예요.')
      }
      let update = client
        .from('meeting_participants')
        .update({ status })
        .eq('id', participantId)
        .eq('status', 'PENDING')
      // Guard against cancel + reapply reusing the same participant ID.
      if (expectedJoinedAt !== undefined) update = update.eq('joined_at', expectedJoinedAt)
      const { data, error } = await update.select().maybeSingle()
      if (error) fail(error, '신청 상태를 변경하지 못했어요.')
      if (!data) throw new Error('신청 상태가 변경되었어요. 목록을 다시 확인해 주세요.')
      return toParticipant(data as ParticipantRow)
    },
  }

  const chat: ChatRepository = {
    async listMessages(meetingId) {
      const { data, error } = await client
        .from('messages')
        .select('*')
        .eq('meeting_id', meetingId)
        .order('created_at').order('id')
      if (error) fail(error, '메시지를 불러오지 못했어요.')
      return (data as MessageRow[]).map(toMessage)
    },

    async listLastMessages(meetingIds) {
      const latest: [string, Message][] = []
      for (const ids of idBatches(meetingIds)) {
        // Apply limit to each embedded room, not to the global message result.
        // Existing RLS still filters messages to host/confirmed participants.
        const { data, error } = await client
          .from('meetings')
          .select('id,messages(id,meeting_id,sender_id,content,created_at)')
          .in('id', ids)
          .order('created_at', { referencedTable: 'messages', ascending: false })
          .order('id', { referencedTable: 'messages', ascending: false })
          .limit(1, { referencedTable: 'messages' })
        if (error) fail(error, '메시지를 불러오지 못했어요.')
        for (const row of data as { id: string; messages: MessageRow[] }[]) {
          if (row.messages[0]) latest.push([row.id, toMessage(row.messages[0])])
        }
      }
      return Object.fromEntries(latest)
    },

    async sendMessage(meetingId, senderId, content) {
      const text = content.trim()
      if (!text) throw new Error('메시지를 입력해 주세요.')
      const { data, error } = await client
        .from('messages')
        .insert({ meeting_id: meetingId, sender_id: senderId, content: text })
        .select()
        .single()
      if (error) fail(error, '메시지를 보내지 못했어요.')
      return toMessage(data as MessageRow)
    },

    subscribe(meetingId, onMessage, onStatus) {
      onStatus?.('connecting')
      const channel = client
        .channel(`messages:${meetingId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'messages', filter: `meeting_id=eq.${meetingId}` },
          (payload) => onMessage(toMessage(payload.new as MessageRow)),
        )
        .subscribe((status) => {
          // SUBSCRIBED → live, CHANNEL_ERROR·TIMED_OUT·CLOSED → closed
          onStatus?.(status === 'SUBSCRIBED' ? 'live' : 'closed')
        })
      return () => {
        void client.removeChannel(channel)
      }
    },
  }

  const analytics: AnalyticsRepository = {
    async track(eventName, properties = {}, userId = null) {
      const { error } = await client.from('analytics_events').insert({
        user_id: userId,
        session_id: getSessionId(),
        event_name: eventName,
        properties,
      })
      if (error) console.warn('[analytics] 이벤트 기록 실패', eventName, error.message)
    },

    async getSummary() {
      const { data, error } = await client.rpc('get_analytics_summary')
      if (error) fail(error, '분석 데이터를 불러오지 못했어요.')
      const summary = data as AnalyticsSummary
      // 구버전 RPC 응답에도 안전하도록 기본값 보강
      return {
        ...summary,
        confirmedMatches: summary.confirmedMatches ?? 0,
        chattedConfirmedMatches: summary.chattedConfirmedMatches ?? 0,
        funnelSessions: summary.funnelSessions ?? [],
      }
    },
  }

  async function phase2MutationActor(expectedUserId?: string) {
    const user = await auth.getCurrentUser()
    if (expectedUserId && user?.id !== expectedUserId) {
      throw new Error('로그인 계정이 바뀌었어요. 다시 시도해 주세요.')
    }
    return user
  }

  // 성공한 변경의 별도 닉네임 조회 실패는 저장 실패가 아닙니다.
  // 네트워크 단절 때에는 저장 여부가 불확실하므로 사용자가 먼저 목록을 확인합니다.
  const phase2Names = async (ids: string[]): Promise<Record<string, string>> => {
    try { return await auth.getNicknames(ids) } catch { return {} }
  }
  function phase2MutationFail(error: DbError, fallback: string): never {
    if (!error.code) throw new Error('저장 여부를 확인하지 못했어요. 다시 등록하기 전에 목록을 새로 확인해 주세요.')
    return fail(error, fallback)
  }

  const support: SupportRepository = {
    async list() {
      const { data, error } = await client.from('inquiries').select('*').order('created_at', { ascending: false })
      if (error) fail(error, '문의 목록을 불러오지 못했어요.')
      const rows = data as InquiryRow[]
      const names = rows.length > 0 ? await phase2Names(rows.map((r) => r.author_id)) : {}
      return rows.map((r) => toInquiry(r, names[r.author_id] ?? '회원'))
    },

    async create(draft, scope) {
      const user = await phase2MutationActor(scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 문의를 등록할 수 있어요.')
      const { data, error } = await client
        .from('inquiries')
        .insert({
          author_id: user.id,
          category: draft.category,
          title: draft.title.trim(),
          content: draft.content.trim(),
          status: 'RECEIVED',
        })
        .select()
        .single()
      if (error) phase2MutationFail(error, '문의를 등록하지 못했어요.')
      const row = data as InquiryRow
      const names = await phase2Names([row.author_id])
      return toInquiry(row, names[row.author_id] ?? '회원')
    },

    async update(id, draft, scope) {
      if (scope?.expectedUserId) await phase2MutationActor(scope.expectedUserId)
      const { data, error } = await client
        .from('inquiries')
        .update({
          category: draft.category,
          title: draft.title.trim(),
          content: draft.content.trim(),
        })
        .eq('id', id)
        .select()
        .single()
      if (error) phase2MutationFail(error, '문의를 수정하지 못했어요.')
      const row = data as InquiryRow
      const names = await phase2Names([row.author_id])
      return toInquiry(row, names[row.author_id] ?? '회원')
    },

    async reply(id, status, adminReply, options) {
      if (options?.expectedUserId) await phase2MutationActor(options.expectedUserId)
      const text = adminReply?.trim() || null
      const { data, error } = await client
        .from('inquiries')
        .update({ status, admin_reply: text })
        .eq('id', id)
        .select()
        .single()
      if (error) phase2MutationFail(error, '문의 답변을 저장하지 못했어요.')
      const row = data as InquiryRow
      const names = await phase2Names([row.author_id])
      return toInquiry(row, names[row.author_id] ?? '회원')
    },
  }

  const partners: PartnersRepository = {
    async list(filter = {}) {
      let query = client.from('restaurant_promotions').select('*').order('created_at', { ascending: false })
      if (filter.menuCategory) query = query.eq('menu_category', filter.menuCategory)
      if (filter.benefitType) query = query.eq('benefit_type', filter.benefitType)
      if (filter.activeOnly) query = query.eq('status', 'ACTIVE').gte('valid_until', todayLocalDate())
      if (filter.region && sanitize(filter.region)) {
        const q = sanitize(filter.region)
        query = query.or(`region.ilike.%${q}%,address.ilike.%${q}%,restaurant_name.ilike.%${q}%,benefit_title.ilike.%${q}%`)
      }
      const { data, error } = await query
      if (error) fail(error, '식당 홍보 목록을 불러오지 못했어요.')
      const rows = data as PromotionRow[]
      const names = rows.length > 0 ? await phase2Names(rows.map((r) => r.owner_id)) : {}
      return rows
        .map((r) => toPromotion(r, names[r.owner_id] ?? '점주'))
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'ACTIVE' ? -1 : 1))
    },

    async create(draft, scope) {
      const user = await phase2MutationActor(scope?.expectedUserId)
      if (!user) throw new Error('로그인 후 식당 홍보를 등록할 수 있어요.')
      const { data, error } = await client
        .from('restaurant_promotions')
        .insert({
          owner_id: user.id,
          restaurant_name: draft.restaurantName.trim(),
          menu_category: draft.menuCategory,
          region: draft.region.trim(),
          address: draft.address.trim(),
          benefit_type: draft.benefitType,
          benefit_title: draft.benefitTitle.trim(),
          benefit_detail: draft.benefitDetail.trim(),
          min_participants: draft.minParticipants,
          valid_until: draft.validUntil,
          usage_guide: draft.usageGuide.trim() || DEFAULT_PROMOTION_GUIDE,
          contact_phone: draft.contactPhone?.trim() || null,
          status: 'ACTIVE',
        })
        .select()
        .single()
      if (error) phase2MutationFail(error, '식당 홍보를 등록하지 못했어요.')
      const row = data as PromotionRow
      const names = await phase2Names([row.owner_id])
      return toPromotion(row, names[row.owner_id] ?? '점주')
    },

    async update(id, draft, scope) {
      if (scope?.expectedUserId) await phase2MutationActor(scope.expectedUserId)
      const { data, error } = await client
        .from('restaurant_promotions')
        .update({
          restaurant_name: draft.restaurantName.trim(),
          menu_category: draft.menuCategory,
          region: draft.region.trim(),
          address: draft.address.trim(),
          benefit_type: draft.benefitType,
          benefit_title: draft.benefitTitle.trim(),
          benefit_detail: draft.benefitDetail.trim(),
          min_participants: draft.minParticipants,
          valid_until: draft.validUntil,
          usage_guide: draft.usageGuide.trim() || DEFAULT_PROMOTION_GUIDE,
          contact_phone: draft.contactPhone?.trim() || null,
        })
        .eq('id', id)
        .select()
        .single()
      if (error) phase2MutationFail(error, '식당 홍보를 수정하지 못했어요.')
      const row = data as PromotionRow
      const names = await phase2Names([row.owner_id])
      return toPromotion(row, names[row.owner_id] ?? '점주')
    },

    async setStatus(id, status, scope) {
      if (scope?.expectedUserId) await phase2MutationActor(scope.expectedUserId)
      const { data, error } = await client
        .from('restaurant_promotions')
        .update({ status })
        .eq('id', id)
        .select()
        .single()
      if (error) phase2MutationFail(error, '홍보 상태를 변경하지 못했어요.')
      const row = data as PromotionRow
      const names = await phase2Names([row.owner_id])
      return toPromotion(row, names[row.owner_id] ?? '점주')
    },
  }

  return { mode: 'supabase', auth, meetings, chat, analytics, support, partners }
}
