/**
 * IEUM 도메인 공통 타입 (팀장 소유 — 변경이 필요하면 팀장에게 요청)
 *
 * DB 컬럼은 snake_case, 프론트엔드 타입은 camelCase 입니다.
 * 변환은 src/services/supabase/supabaseRepositories.ts 에서 처리합니다.
 */

/** 데이터 소스 모드 — VITE_DATA_SOURCE 값 */
export type DataSourceMode = 'mock' | 'supabase'

/** 식사 메뉴 카테고리 (Phase 1: Meal Matching) */
export const MENU_CATEGORIES = [
  '삼겹살',
  '닭갈비',
  '전골',
  '보쌈',
  '일식',
  '중식',
  '양식',
  '기타',
] as const
export type MenuCategory = (typeof MENU_CATEGORIES)[number]

/** 모임 모집 상태: 모집중 / 정원 마감 / 종료 */
export type MeetingStatus = 'OPEN' | 'FULL' | 'CLOSED'

/** 참여 신청 상태: 승인 대기 / 확정 / 취소 */
export type ParticipantStatus = 'PENDING' | 'CONFIRMED' | 'CANCELLED'

/** 로그인한 사용자 (인증 정보만) */
export interface AuthUser {
  id: string
  email: string
}

/** 사용자 역할 — 관리자 승격은 DB 에서만 부여 (클라이언트 프로필 수정 불가) */
export type UserRole = 'USER' | 'ADMIN'

/** profiles 테이블 */
export interface Profile {
  id: string
  nickname: string
  bio: string
  preferredCategories: MenuCategory[]
  preferredArea: string
  trustScore: number
  role?: UserRole
  avatarPath?: string | null // owner-scoped object key, not a user-supplied URL
  avatarUrl?: string | null // computed from the key (mock: bounded local WebP data URL)
  /** Read-only illustration on untouched demo host cards; never an uploaded avatar or a DB column. */
  demoHostPortraitUrl?: string | null
  /** Return-only warning: profile change succeeded but an old public object may remain. */
  avatarCleanupWarning?: string
  createdAt: string // ISO 8601
}

/** profiles 중 사용자가 직접 수정할 수 있는 항목 */
export type ProfileUpdate = Partial<
  Pick<Profile, 'nickname' | 'bio' | 'preferredCategories' | 'preferredArea'>
>

/** Only independent, user-chosen pins or Kakao place IDs for linking are persisted. */
export type MeetingLocationPin =
  | { provider: 'kakao'; kind: 'manual-pin'; lat: number; lng: number }
  | { provider: 'kakao'; kind: 'place-link'; placeId: string }

/** meetings 테이블 + 확정 참여 인원 수(파생 값) */
export interface Meeting {
  id: string
  hostId: string
  title: string
  menuCategory: MenuCategory
  location: string
  regionCode?: string | null
  menuName?: string | null
  menuPhotoPath?: string | null // immutable, host and meeting scoped
  menuPhotoUrl?: string | null // derived by adapter, never a draft field
  menuPhotoCleanupWarning?: string // return-only after committed save
  locationPin?: MeetingLocationPin | null // optional independent pin or Kakao link
  meetAt: string // ISO 8601
  maxParticipants: number // 호스트 포함 최대 인원 (2 이상)
  status: MeetingStatus
  description: string
  /** 1인 예상 비용(원). 값이 없으면 null → UI "미정" */
  estimatedCost?: number | null
  createdAt: string // ISO 8601
  /** 확정(CONFIRMED) 참여자 수 — 호스트 제외 */
  confirmedCount: number
}

/** 모집글 작성/수정 입력값 */
export type MeetingDraft = Pick<
  Meeting,
  'title' | 'menuCategory' | 'location' | 'locationPin' | 'menuName' | 'regionCode' | 'meetAt' | 'maxParticipants' | 'description' | 'estimatedCost'
> & { menuPhoto?: Blob | null } // undefined: preserve, null: remove

/** meeting_participants 테이블 */
export interface MeetingParticipant {
  id: string
  meetingId: string
  userId: string
  status: ParticipantStatus
  joinedAt: string // ISO 8601
}

/** messages 테이블 */
export interface Message {
  id: string
  meetingId: string
  senderId: string
  content: string
  createdAt: string // ISO 8601
}

/** 홈 피드 필터 — 값이 없으면 해당 조건은 적용하지 않음 */
export interface MeetingFilter {
  /** Public discovery only: exclude ended/explicitly closed meetings on the server. History and analytics omit this. */
  discoverableOnly?: boolean
  menuCategory?: MenuCategory
  location?: string // 부분 일치
  status?: MeetingStatus
  date?: string // YYYY-MM-DD (meetAt 날짜, 로컬 시간 기준)
  query?: string // 제목·설명 키워드
}

/** 수집 이벤트 표준 7종 (planning/07-customer-data-analytics.md) */
export const ANALYTICS_EVENT_NAMES = [
  'page_view',
  'filter_applied',
  'meeting_viewed',
  'meeting_created',
  'join_requested',
  'join_cancelled',
  'chat_message_sent',
] as const
export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number]

/** 전환 깔때기 단계 순서 (방문 → 필터 → 상세 → 신청 → 채팅) */
export const ANALYTICS_FUNNEL = [
  'page_view',
  'filter_applied',
  'meeting_viewed',
  'join_requested',
  'chat_message_sent',
] as const satisfies readonly AnalyticsEventName[]

/** 깔때기 한 단계의 고유 세션 수 */
export interface FunnelSessionStep {
  event: (typeof ANALYTICS_FUNNEL)[number]
  /** 이 이벤트를 1번 이상 남긴 고유 세션 수 */
  sessions: number
  /** 그중 직전 단계 이벤트도 남긴 세션 수 (첫 단계는 sessions 와 같음) — 전환율 = fromPrevious ÷ 직전 sessions ≤ 100% */
  fromPrevious: number
}

/** properties 에는 이메일·실명·채팅 원문을 넣지 않습니다. */
export type AnalyticsProperties = Record<string, string | number | boolean | null>

/** analytics_events 테이블 */
export interface AnalyticsEvent {
  id: string
  userId: string | null // 비로그인 허용
  sessionId: string
  eventName: AnalyticsEventName
  properties: AnalyticsProperties
  createdAt: string // ISO 8601
}

/** /insights 대시보드용 익명 집계 결과 */
export interface AnalyticsSummary {
  /** 이벤트별 발생 건수 (7종 모두 포함, 없으면 0) */
  eventCounts: Record<AnalyticsEventName, number>
  totalMeetings: number
  /** PENDING + CONFIRMED 참여 신청 수 */
  activeJoinRequests: number
  /** 메뉴 카테고리별 모임 수와 활성 참여 신청 수 */
  categoryStats: { menuCategory: MenuCategory; meetingCount: number; joinCount: number }[]
  /** CONFIRMED 참여가 1건 이상인 고유 모임 수 */
  confirmedMatches: number
  /** 그중 실제 저장된 메시지가 1건 이상 있는 고유 모임 수 */
  chattedConfirmedMatches: number
  /** 깔때기 단계별 고유 세션 수 (ANALYTICS_FUNNEL 순서). 예전 RPC 응답에는 없을 수 있어 빈 배열로 보강 */
  funnelSessions: FunnelSessionStep[]
}

// ---------------------------------------------------------------------
// Phase 2 확장 도메인 타입 (고객 소통 창구 · 식당 홍보)
// ---------------------------------------------------------------------

/** 고객 소통 창구 문의 유형 */
export const INQUIRY_CATEGORIES = ['SUGGESTION', 'BUG', 'SAFETY', 'PARTNER', 'ETC'] as const
export type InquiryCategory = (typeof INQUIRY_CATEGORIES)[number]

/** 고객 소통 창구 처리 상태: 접수됨 / 검토 중 / 답변 완료 */
export type InquiryStatus = 'RECEIVED' | 'IN_REVIEW' | 'ANSWERED'

/** inquiries 테이블 — 작성자 본인과 관리자만 열람 가능 */
export interface Inquiry {
  id: string
  authorId: string
  authorNickname: string
  category: InquiryCategory
  title: string
  content: string
  status: InquiryStatus
  adminReply: string | null
  repliedAt: string | null
  createdAt: string // ISO 8601
  updatedAt: string // ISO 8601
}

/** 문의 작성·수정 입력값 */
export type InquiryDraft = Pick<Inquiry, 'category' | 'title' | 'content'>

/** 식당 홍보 혜택 유형: 할인율 / 무료 메뉴·음료 / 단체 특전 */
export const PROMOTION_BENEFIT_TYPES = ['DISCOUNT', 'FREEBIE', 'GROUP_SET'] as const
export type PromotionBenefitType = (typeof PROMOTION_BENEFIT_TYPES)[number]

/** 식당 홍보 상태: 진행 중 / 종료 */
export type PromotionStatus = 'ACTIVE' | 'CLOSED'

/** restaurant_promotions 테이블 */
export interface RestaurantPromotion {
  id: string
  ownerId: string
  ownerNickname: string
  restaurantName: string
  menuCategory: MenuCategory
  region: string
  address: string
  benefitType: PromotionBenefitType
  benefitTitle: string
  benefitDetail: string
  minParticipants: number
  validUntil: string // YYYY-MM-DD
  usageGuide: string
  contactPhone: string | null
  status: PromotionStatus
  createdAt: string // ISO 8601
}

/** 식당 홍보 등록·수정 입력값 */
export type PromotionDraft = Pick<
  RestaurantPromotion,
  | 'restaurantName'
  | 'menuCategory'
  | 'region'
  | 'address'
  | 'benefitType'
  | 'benefitTitle'
  | 'benefitDetail'
  | 'minParticipants'
  | 'validUntil'
  | 'usageGuide'
  | 'contactPhone'
>

/** 식당 홍보 목록 필터 */
export interface PromotionFilter {
  menuCategory?: MenuCategory
  region?: string
  benefitType?: PromotionBenefitType
  activeOnly?: boolean
}
