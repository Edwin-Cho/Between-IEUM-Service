/**
 * Repository 인터페이스 (팀장 소유)
 *
 * 페이지·컴포넌트는 이 인터페이스만 사용하고, 구현(Mock / Supabase)은
 * src/services/index.ts 가 VITE_DATA_SOURCE 에 따라 골라 줍니다.
 * 모든 메서드는 실패 시 사용자에게 보여 줄 수 있는 한국어 메시지의 Error 를 던집니다.
 */
import type {
  AnalyticsEventName,
  AnalyticsProperties,
  AnalyticsSummary,
  AuthUser,
  DataSourceMode,
  Inquiry,
  InquiryDraft,
  InquiryStatus,
  Meeting,
  MeetingDraft,
  MeetingFilter,
  MeetingParticipant,
  Message,
  ParticipantStatus,
  Profile,
  ProfileUpdate,
  PromotionDraft,
  PromotionFilter,
  PromotionStatus,
  RestaurantPromotion,
} from '../types/domain'

export interface AuthRepository {
  getCurrentUser(): Promise<AuthUser | null>
  signUp(email: string, password: string, nickname: string): Promise<AuthUser>
  signIn(email: string, password: string): Promise<AuthUser>
  /** 데모 체험 계정으로 로그인 (Mock 모드 전용, Supabase 모드에서는 오류) */
  signInDemo(): Promise<AuthUser>
  signOut(): Promise<void>
  /** 로그인 상태 변화 구독 — 반환된 함수를 호출하면 구독 해제 */
  onAuthChange(callback: (user: AuthUser | null) => void): () => void
  getProfile(userId: string): Promise<Profile | null>
  /** Batch nickname lookup; missing profiles are omitted. */
  getNicknames(userIds: string[]): Promise<Record<string, string>>
  updateProfile(userId: string, update: ProfileUpdate): Promise<Profile>
  /** Save a client-sanitized static WebP avatar for the signed-in account. */
  updateAvatar(userId: string, blob: Blob): Promise<Profile>
  removeAvatar(userId: string): Promise<Profile>
}

export interface MeetingRepository {
  /** 필터에 맞는 모임 목록 (모임 일시 오름차순) */
  list(filter?: MeetingFilter): Promise<Meeting[]>
  getById(id: string): Promise<Meeting | null>
  create(hostId: string, draft: MeetingDraft): Promise<Meeting>
  update(id: string, draft: MeetingDraft): Promise<Meeting>
  /** 내가 만든 모임과 내가 신청(PENDING/CONFIRMED)한 모임 */
  listMine(userId: string): Promise<{ hosted: Meeting[]; joined: Meeting[]; myStatus: Record<string, ParticipantStatus> }>
  listParticipants(meetingId: string): Promise<MeetingParticipant[]>
  /** 참여 신청 (취소했던 신청은 다시 PENDING 으로) — OPEN 모임만 가능 */
  requestJoin(meetingId: string, userId: string): Promise<MeetingParticipant>
  cancelJoin(meetingId: string, userId: string): Promise<void>
  /** 호스트가 신청을 승인(CONFIRMED)하거나 거절(CANCELLED) — 정원이 차면 모임은 FULL */
  setParticipantStatus(
    participantId: string,
    status: Extract<ParticipantStatus, 'CONFIRMED' | 'CANCELLED'>,
    expectedJoinedAt?: string,
  ): Promise<MeetingParticipant>
}

export type ChatConnectionStatus = 'connecting' | 'live' | 'closed'

export interface ChatRepository {
  /** 호스트 또는 CONFIRMED 참여자만 조회 가능 (작성 시각 오름차순) */
  listMessages(meetingId: string): Promise<Message[]>
  /** At most one latest message per requested room visible to the current user. */
  listLastMessages(meetingIds: string[]): Promise<Record<string, Message>>
  sendMessage(meetingId: string, senderId: string, content: string): Promise<Message>
  /** 새 메시지 실시간 구독 — 반환된 함수를 호출하면 구독 해제. onStatus 로 연결 상태 전달 */
  subscribe(
    meetingId: string,
    onMessage: (message: Message) => void,
    onStatus?: (status: ChatConnectionStatus) => void,
  ): () => void
}

export interface AnalyticsRepository {
  /** 이벤트 기록 — 실패해도 화면 동작을 막지 않도록 내부에서 오류를 삼킵니다 */
  track(eventName: AnalyticsEventName, properties?: AnalyticsProperties, userId?: string | null): Promise<void>
  getSummary(): Promise<AnalyticsSummary>
}

/** 선택적 작성자 스코프. 인증 변경 중인 오래된 폼의 요청을 다른 계정으로 처리하지 않습니다. */
export interface MutationScope {
  expectedUserId?: string
}

export interface SupportRepository {
  /** 로그인 사용자의 본인 문의 목록 (관리자면 전체 목록). asAdmin 은 Mock 시연 토글 전용 */
  list(options?: { asAdmin?: boolean }): Promise<Inquiry[]>
  create(draft: InquiryDraft, scope?: MutationScope): Promise<Inquiry>
  /** 접수됨(미답변) 상태의 본인 문의 수정 */
  update(id: string, draft: InquiryDraft, scope?: MutationScope): Promise<Inquiry>
  /** 관리자 전용 상태 변경 및 공식 답변 등록·수정 */
  reply(id: string, status: InquiryStatus, adminReply: string | null, options?: MutationScope & { asAdmin?: boolean }): Promise<Inquiry>
}

export interface PartnersRepository {
  /** 식당 홍보 목록 조회 (유효기간 만료 항목은 자동으로 CLOSED 처리) */
  list(filter?: PromotionFilter): Promise<RestaurantPromotion[]>
  create(draft: PromotionDraft, scope?: MutationScope): Promise<RestaurantPromotion>
  update(id: string, draft: PromotionDraft, scope?: MutationScope): Promise<RestaurantPromotion>
  setStatus(id: string, status: PromotionStatus, scope?: MutationScope): Promise<RestaurantPromotion>
}

export interface Repositories {
  mode: DataSourceMode
  auth: AuthRepository
  meetings: MeetingRepository
  chat: ChatRepository
  analytics: AnalyticsRepository
  support: SupportRepository
  partners: PartnersRepository
}
