/**
 * Mock 모드 시드 데이터 — 한국 식사 메이트 모임, 데모 계정, 초기 퍼널 이벤트
 * 일시는 시드를 만드는 시점(now) 기준 상대값이라 언제 열어도 "다가오는 모임"이 보입니다.
 */
import type {
  AnalyticsEvent,
  AnalyticsEventName,
  Inquiry,
  Meeting,
  MeetingParticipant,
  Message,
  Profile,
  RestaurantPromotion,
} from '../types/domain'

/** Mock 전용 로그인 정보 — 실제 비밀번호를 쓰지 마세요.
 *  password 는 코드 안의 시드에만 있고, localStorage 에는 저장하지 않습니다. */
export interface MockUser {
  id: string
  email: string
  password?: string
}

/** 저장용 모임 (confirmedCount 는 조회 시 계산) */
export type StoredMeeting = Omit<Meeting, 'confirmedCount'>

/** 저장용 문의 (authorNickname 은 조회 시 profiles 에서 매핑) */
export type StoredInquiry = Omit<Inquiry, 'authorNickname'>

/** 저장용 식당 홍보 (ownerNickname 은 조회 시 profiles 에서 매핑) */
export type StoredPromotion = Omit<RestaurantPromotion, 'ownerNickname'>

export interface MockDatabase {
  version: 1
  users: MockUser[]
  profiles: Profile[]
  meetings: StoredMeeting[]
  participants: MeetingParticipant[]
  messages: Message[]
  events: AnalyticsEvent[]
  inquiries: StoredInquiry[]
  promotions: StoredPromotion[]
}

export const DEMO_USER_ID = 'user-demo'
export const DEMO_EMAIL = 'demo@ieum.app'
export const DEMO_PASSWORD = 'ieum-demo'

export function createSeedDatabase(now: Date = new Date()): MockDatabase {
  /** now 기준 dayOffset 일 뒤 hour:minute (로컬 시간) */
  const at = (dayOffset: number, hour: number, minute = 0): string => {
    const d = new Date(now)
    d.setDate(d.getDate() + dayOffset)
    d.setHours(hour, minute, 0, 0)
    return d.toISOString()
  }
  const ago = (minutes: number): string => new Date(now.getTime() - minutes * 60_000).toISOString()

  const users: MockUser[] = [
    { id: DEMO_USER_ID, email: DEMO_EMAIL, password: DEMO_PASSWORD },
    { id: 'user-jiwoo', email: 'jiwoo@ieum.app', password: 'ieum-demo' },
    { id: 'user-minho', email: 'minho@ieum.app', password: 'ieum-demo' },
    { id: 'user-seoyeon', email: 'seoyeon@ieum.app', password: 'ieum-demo' },
    { id: 'user-hyun', email: 'hyun@ieum.app', password: 'ieum-demo' },
  ]

  const profiles: Profile[] = [
    {
      id: DEMO_USER_ID,
      nickname: '이음체험',
      bio: '점심엔 든든하게, 저녁엔 가볍게 함께 먹을 분을 찾아요.',
      preferredCategories: ['삼겹살', '양식'],
      preferredArea: '서울 마포구',
      trustScore: 80,
      createdAt: ago(60 * 24 * 30),
    },
    {
      id: 'user-jiwoo',
      nickname: '지우',
      bio: '강남 직장인, 퇴근 후 고기 메이트 구해요.',
      preferredCategories: ['삼겹살', '중식'],
      preferredArea: '서울 강남구',
      trustScore: 92,
      createdAt: ago(60 * 24 * 60),
    },
    {
      id: 'user-minho',
      nickname: '민호',
      bio: '신촌 대학원생입니다. 점심 같이 드실 분!',
      preferredCategories: ['닭갈비', '삼겹살'],
      preferredArea: '서울 서대문구',
      trustScore: 85,
      createdAt: ago(60 * 24 * 45),
    },
    {
      id: 'user-seoyeon',
      nickname: '서연',
      bio: '전골·찌개 좋아해요. 조용히 먹고 헤어지는 모임 선호합니다.',
      preferredCategories: ['전골', '보쌈'],
      preferredArea: '서울 중구',
      trustScore: 88,
      createdAt: ago(60 * 24 * 20),
    },
    {
      id: 'user-hyun',
      nickname: '현',
      bio: '판교 개발자, 점심 메뉴 고민 함께 해요.',
      preferredCategories: ['보쌈', '일식'],
      preferredArea: '경기 성남시',
      trustScore: 76,
      createdAt: ago(60 * 24 * 10),
    },
  ]

  const meetings: StoredMeeting[] = [
    {
      id: 'meeting-1',
      hostId: 'user-jiwoo',
      title: '강남역 삼겹살 2인분 같이 드실 분',
      menuCategory: '삼겹살',
      location: '서울 강남구 강남역 11번 출구 인근',
      meetAt: at(1, 19, 0),
      maxParticipants: 2,
      status: 'OPEN',
      description: '2인분부터 주문 가능한 집이라 한 분만 구해요. 1시간 정도 식사만 하고 헤어져요.',
      estimatedCost: 18000,
      createdAt: ago(180),
    },
    {
      id: 'meeting-2',
      hostId: 'user-minho',
      title: '신촌 닭갈비 점심 메이트',
      menuCategory: '닭갈비',
      location: '서울 서대문구 신촌역 2번 출구',
      meetAt: at(1, 12, 0),
      maxParticipants: 3,
      status: 'OPEN',
      description: '철판 닭갈비 + 볶음밥까지. 점심시간 안에 끝내요.',
      estimatedCost: 15000,
      createdAt: ago(240),
    },
    {
      id: 'meeting-3',
      hostId: 'user-seoyeon',
      title: '을지로 부대전골 3인 모집',
      menuCategory: '전골',
      location: '서울 중구 을지로3가역',
      meetAt: at(2, 18, 30),
      maxParticipants: 3,
      status: 'FULL',
      description: '전골은 3인이 딱 좋아요. 퇴근길에 편하게 오세요.',
      estimatedCost: 20000,
      createdAt: ago(60 * 26),
    },
    {
      id: 'meeting-4',
      hostId: 'user-hyun',
      title: '판교 보쌈 정식 나눠 먹어요',
      menuCategory: '보쌈',
      location: '경기 성남시 분당구 판교역',
      meetAt: at(3, 12, 10),
      maxParticipants: 2,
      status: 'OPEN',
      description: '보쌈 정식 2인 세트 나눠 드실 분. 판교역 도보 5분.',
      estimatedCost: 16000,
      createdAt: ago(60 * 5),
    },
    {
      id: 'meeting-5',
      hostId: 'user-hyun',
      title: '성수 오마카세 런치 4인',
      menuCategory: '일식',
      location: '서울 성동구 성수동 카페거리',
      meetAt: at(4, 12, 0),
      maxParticipants: 4,
      status: 'OPEN',
      description: '4인 예약 시 할인되는 런치 코스예요. 예상 비용 1인 3만 원.',
      estimatedCost: 30000,
      createdAt: ago(60 * 30),
    },
    {
      id: 'meeting-6',
      hostId: 'user-jiwoo',
      title: '연남동 마라샹궈 같이 골라요',
      menuCategory: '중식',
      location: '서울 마포구 연남동',
      meetAt: at(2, 19, 30),
      maxParticipants: 4,
      status: 'OPEN',
      description: '여럿이 담을수록 다양하게 먹을 수 있어요. 맵기는 함께 정해요.',
      estimatedCost: null,
      createdAt: ago(60 * 8),
    },
    {
      id: 'meeting-7',
      hostId: DEMO_USER_ID,
      title: '홍대 파스타 2인 세트',
      menuCategory: '양식',
      location: '서울 마포구 홍대입구역 9번 출구',
      meetAt: at(5, 18, 0),
      maxParticipants: 2,
      status: 'OPEN',
      description: '파스타 2개 + 샐러드 세트를 나눠 먹어요.',
      estimatedCost: 22000,
      createdAt: ago(60 * 2),
    },
    {
      id: 'meeting-8',
      hostId: 'user-minho',
      title: '지난주 홍제동 삼겹살 번개',
      menuCategory: '삼겹살',
      location: '서울 서대문구 홍제역',
      meetAt: at(-3, 19, 0),
      maxParticipants: 2,
      status: 'CLOSED',
      description: '종료된 모임이에요.',
      estimatedCost: 15000,
      createdAt: ago(60 * 24 * 5),
    },
  ]

  const participants: MeetingParticipant[] = [
    { id: 'part-1', meetingId: 'meeting-3', userId: DEMO_USER_ID, status: 'CONFIRMED', joinedAt: ago(60 * 20) },
    { id: 'part-2', meetingId: 'meeting-3', userId: 'user-hyun', status: 'CONFIRMED', joinedAt: ago(60 * 19) },
    { id: 'part-3', meetingId: 'meeting-2', userId: 'user-seoyeon', status: 'CONFIRMED', joinedAt: ago(90) },
    { id: 'part-4', meetingId: 'meeting-7', userId: 'user-minho', status: 'PENDING', joinedAt: ago(30) },
    { id: 'part-5', meetingId: 'meeting-5', userId: DEMO_USER_ID, status: 'PENDING', joinedAt: ago(60 * 3) },
    { id: 'part-6', meetingId: 'meeting-8', userId: DEMO_USER_ID, status: 'CONFIRMED', joinedAt: ago(60 * 24 * 4) },
    { id: 'part-7', meetingId: 'meeting-6', userId: 'user-hyun', status: 'CANCELLED', joinedAt: ago(60 * 6) },
  ]

  const messages: Message[] = [
    { id: 'msg-1', meetingId: 'meeting-3', senderId: 'user-seoyeon', content: '안녕하세요! 을지로3가역 4번 출구에서 만나요.', createdAt: ago(60 * 18) },
    { id: 'msg-2', meetingId: 'meeting-3', senderId: DEMO_USER_ID, content: '좋아요, 6시 25분쯤 도착할게요.', createdAt: ago(60 * 17) },
    { id: 'msg-3', meetingId: 'meeting-3', senderId: 'user-hyun', content: '저도 확인했습니다. 그날 봬요!', createdAt: ago(60 * 16) },
    { id: 'msg-4', meetingId: 'meeting-8', senderId: 'user-minho', content: '오늘 즐거웠어요. 다음에 또 함께 식사해요!', createdAt: ago(60 * 24 * 3) },
  ]

  const dayStr = (dayOffset: number): string => {
    const d = new Date(now)
    d.setDate(d.getDate() + dayOffset)
    const mm = String(d.getMonth() + 1).padStart(2, '0')
    const dd = String(d.getDate()).padStart(2, '0')
    return `${d.getFullYear()}-${mm}-${dd}`
  }

  const inquiries: StoredInquiry[] = [
    {
      id: 'inq-1',
      authorId: DEMO_USER_ID,
      category: 'SUGGESTION',
      title: '식당 위치가 지도에서 바로 보이면 좋겠어요',
      content: '모임 상세 화면에서 식당 위치를 바로 지도에서 확인하고 모임 만들기로 이어지면 약속 잡기 훨씬 편할 것 같아요.',
      status: 'ANSWERED',
      adminReply: '좋은 의견 감사해요! 맛집 탐방 탭에서 내 위치 기반 식당 검색과 모임 만들기 자동 연결 기능을 오픈했어요.',
      repliedAt: ago(60 * 5),
      createdAt: ago(60 * 28),
      updatedAt: ago(60 * 5),
    },
    {
      id: 'inq-2',
      authorId: DEMO_USER_ID,
      category: 'BUG',
      title: '모바일에서 필터 선택 후 스크롤 위치가 궁금해요',
      content: '모바일 화면에서 메뉴 필터를 고른 뒤 다시 목록 위로 올라갈 때 부드럽게 보이는지 확인 부탁드려요.',
      status: 'RECEIVED',
      adminReply: null,
      repliedAt: null,
      createdAt: ago(90),
      updatedAt: ago(90),
    },
    {
      id: 'inq-3',
      authorId: 'user-jiwoo',
      category: 'PARTNER',
      title: '강남역 고깃집 단체 할인 제휴 문의드려요',
      content: '강남역 11번 출구 인근 삼겹살 매장을 운영 중입니다. IEUM 3인 이상 모임 고객에게 음료 서비스를 제공하고 싶어요.',
      status: 'IN_REVIEW',
      adminReply: null,
      repliedAt: null,
      createdAt: ago(60 * 12),
      updatedAt: ago(60 * 4),
    },
  ]

  const promotions: StoredPromotion[] = [
    {
      id: 'promo-1',
      ownerId: 'user-jiwoo',
      restaurantName: '성수 연무장 돼지집',
      menuCategory: '삼겹살',
      region: '서울 성수',
      address: '서울 성동구 연무장길 41',
      benefitType: 'FREEBIE',
      benefitTitle: '4인 이상 모임 방문 시 음료 2병 무료',
      benefitDetail: '숙성 삼겹살·목살 4인분 이상 주문 시 테이블당 탄산음료 2병 또는 볶음밥 1인분을 서비스로 드려요.',
      minParticipants: 4,
      validUntil: dayStr(25),
      usageGuide: '결제 전 직원에게 IEUM 모임 채팅방 화면을 제시해 주세요.',
      contactPhone: '02-462-1180',
      status: 'ACTIVE',
      createdAt: ago(60 * 48),
    },
    {
      id: 'promo-2',
      ownerId: 'user-seoyeon',
      restaurantName: '을지로 골목 부대전골',
      menuCategory: '전골',
      region: '서울 을지로',
      address: '서울 중구 을지로 112-3',
      benefitType: 'DISCOUNT',
      benefitTitle: 'IEUM 모임 인증 시 전체 10% 할인',
      benefitDetail: '평일 저녁 18시 이후 3인 이상 전골 세트 주문 시 전체 금액에서 10% 할인해 드려요.',
      minParticipants: 3,
      validUntil: dayStr(18),
      usageGuide: '결제 시 IEUM 모임 상세 또는 확정 채팅방 화면을 보여 주세요.',
      contactPhone: '02-2274-3390',
      status: 'ACTIVE',
      createdAt: ago(60 * 36),
    },
    {
      id: 'promo-3',
      ownerId: 'user-hyun',
      restaurantName: '강남 화로 숯불구이',
      menuCategory: '삼겹살',
      region: '서울 강남',
      address: '서울 강남구 테헤란로4길 28',
      benefitType: 'GROUP_SET',
      benefitTitle: '2~4인 한상 세트 1인 16,000원 특가',
      benefitDetail: '삼겹살 2인분 + 된장찌개 + 공깃밥 구성을 IEUM 모임 전용 1/N 정산 세트로 준비했어요.',
      minParticipants: 2,
      validUntil: dayStr(30),
      usageGuide: '주문 시 IEUM 모임 특가 세트라고 말씀해 주세요.',
      contactPhone: '02-558-8821',
      status: 'ACTIVE',
      createdAt: ago(60 * 24),
    },
    {
      id: 'promo-4',
      ownerId: 'user-minho',
      restaurantName: '홍대 로마 파스타 키친',
      menuCategory: '양식',
      region: '서울 홍대',
      address: '서울 마포구 와우산로21길 19',
      benefitType: 'FREEBIE',
      benefitTitle: '3인 이상 파스타 모임 시 시저 샐러드 증정',
      benefitDetail: '메인 파스타 3종 이상 주문 시 하우스 시저 샐러드 1접시를 함께 제공해요.',
      minParticipants: 3,
      validUntil: dayStr(14),
      usageGuide: '주문 시 IEUM 모임 확정 화면을 제시해 주세요.',
      contactPhone: '02-332-4910',
      status: 'ACTIVE',
      createdAt: ago(60 * 15),
    },
    {
      id: 'promo-5',
      ownerId: DEMO_USER_ID,
      restaurantName: '신촌 철판 닭갈비 하우스',
      menuCategory: '닭갈비',
      region: '서울 신촌',
      address: '서울 서대문구 연세로7길 14',
      benefitType: 'DISCOUNT',
      benefitTitle: '점심 모임 치즈 사리 무료 + 5% 할인',
      benefitDetail: '평일 11:30~14:00 점심 시간대 2인 이상 방문 시 모짜렐라 치즈 사리를 추가해 드려요.',
      minParticipants: 2,
      validUntil: dayStr(21),
      usageGuide: '결제 시 IEUM 모임 채팅방 화면을 제시해 주세요.',
      contactPhone: null,
      status: 'ACTIVE',
      createdAt: ago(60 * 10),
    },
    {
      id: 'promo-6',
      ownerId: 'user-seoyeon',
      restaurantName: '연남 보쌈과 막국수',
      menuCategory: '보쌈',
      region: '서울 홍대',
      address: '서울 마포구 동교로 244',
      benefitType: 'GROUP_SET',
      benefitTitle: '지난달 오픈 기념 보쌈 4인 세트 할인',
      benefitDetail: '오픈 기념 기간 한정 보쌈 대자 + 막국수 2그릇 특가 이벤트예요.',
      minParticipants: 4,
      validUntil: dayStr(-2),
      usageGuide: '이벤트 기간이 종료되었어요.',
      contactPhone: '02-336-7102',
      status: 'ACTIVE',
      createdAt: ago(60 * 24 * 12),
    },
  ]

  return {
    version: 1,
    users,
    profiles,
    meetings,
    participants,
    messages,
    events: createSeedEvents(now, meetings),
    inquiries,
    promotions,
  }
}

/**
 * 초기 퍼널 이벤트 — planning/07 가상 파일럿(N=200 세션) 수치와 같은 비율
 * 방문 200 → 필터 124 → 상세 86 → 신청 18 → 채팅 13, 모집글 작성 8, 신청 취소 3
 */
function createSeedEvents(now: Date, meetings: StoredMeeting[]): AnalyticsEvent[] {
  const openMeetings = meetings.filter((m) => m.status !== 'CLOSED')
  const events: AnalyticsEvent[] = []
  const WEEK_MINUTES = 7 * 24 * 60

  const push = (
    sessionIndex: number,
    eventName: AnalyticsEventName,
    stepMinutes: number,
    properties: AnalyticsEvent['properties'],
  ) => {
    // 세션을 지난 7일에 고르게 흩뿌리고, 세션 안에서는 단계마다 몇 분씩 뒤로
    const sessionStart = now.getTime() - ((sessionIndex * 50) % WEEK_MINUTES) * 60_000 - 60 * 60_000
    events.push({
      id: `event-${events.length + 1}`,
      userId: null,
      sessionId: `seed-session-${sessionIndex}`,
      eventName,
      properties,
      createdAt: new Date(sessionStart + stepMinutes * 60_000).toISOString(),
    })
  }

  for (let i = 0; i < 200; i++) {
    const meeting = openMeetings[i % openMeetings.length]
    push(i, 'page_view', 0, { path: '/', referrer: i % 3 === 0 ? 'instagram' : 'direct' })
    if (i < 124) {
      push(i, 'filter_applied', 1, {
        menuCategory: meeting.menuCategory,
        location: null,
        status: 'OPEN',
        hasQuery: i % 4 === 0,
      })
    }
    if (i < 86) {
      push(i, 'meeting_viewed', 2, { meetingId: meeting.id, menuCategory: meeting.menuCategory, status: meeting.status })
    }
    if (i < 18) {
      push(i, 'join_requested', 3, { meetingId: meeting.id, menuCategory: meeting.menuCategory, location: meeting.location })
    }
    if (i < 3) {
      push(i, 'join_cancelled', 4, { meetingId: meeting.id, reason: 'schedule_conflict' })
    }
    if (i < 13) {
      push(i, 'chat_message_sent', 5, { meetingId: meeting.id, messageLength: 18 + i })
    }
    if (i < 8) {
      push(i, 'meeting_created', 6, {
        meetingId: meetings[i].id,
        menuCategory: meetings[i].menuCategory,
        location: meetings[i].location,
        maxParticipants: meetings[i].maxParticipants,
      })
    }
  }
  return events
}
