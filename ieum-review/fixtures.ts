import type { MenuCategory, Profile } from '../src/types/domain'
import type { Inquiry, Meal, Request, Snapshot } from './contracts'

/** Everything the demo stores in one tab, for all four sample people. */
export type Sample = Pick<Snapshot, 'user' | 'profiles' | 'meals' | 'requests' | 'messages' | 'notices'> & {
  /** Last read message time by `user/meeting` */
  reads: Record<string, string>
  /** Who blocked whom, as `blocker/blocked` */
  blocks: string[]
  /** Questions by person. Nobody answers them in the demo. */
  asked: Record<string, Inquiry[]>
}

export interface Venue {
  id: string
  name: string
  menu: MenuCategory
  area: string
  station: string
  distance: number
}

export const venues: Venue[] = [
  { id: 'han', name: '한결 삼겹살', menu: '삼겹살', area: '둔산동', station: '시청역', distance: 240 },
  { id: 'dam', name: '소담 전골', menu: '전골', area: '둔산동', station: '시청역', distance: 320 },
  { id: 'dal', name: '달빛 보쌈', menu: '보쌈', area: '둔산동', station: '시청역', distance: 380 },
  { id: 'bom', name: '봄날 식탁', menu: '양식', area: '둔산동', station: '시청역', distance: 450 },
  { id: 'san', name: '산들 닭갈비', menu: '닭갈비', area: '탄방동', station: '탄방역', distance: 160 },
  { id: 'gyeol', name: '결 초밥', menu: '일식', area: '탄방동', station: '탄방역', distance: 280 },
  { id: 'sol', name: '솔밭 보쌈', menu: '보쌈', area: '월평동', station: '월평역', distance: 220 },
  { id: 'moon', name: '월평 닭갈비', menu: '닭갈비', area: '월평동', station: '월평역', distance: 410 },
  { id: 'star', name: '별빛 반점', menu: '중식', area: '갈마동', station: '갈마역', distance: 190 },
]

export function dateInput(date: Date) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

export function day(offset: number) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return dateInput(date)
}

export function fixtures(): Sample {
  const createdAt = new Date().toISOString()
  const profiles = ['민지', '지우', '하늘', '다온'].map((nickname, i): Profile => ({
    id: ['min', 'ji', 'sky', 'da'][i], nickname, bio: ['맛있는 저녁과 가벼운 대화를 좋아해요.', '퇴근 후 맛집을 찾아다녀요.',
      '편안한 저녁을 함께해요.', '새로운 메뉴를 좋아해요.'][i], preferredArea: '대전 서구',
    preferredCategories: ['삼겹살', '닭갈비'], trustScore: 0, createdAt,
  }))

  function meal(id: string, hostId: string, title: string, menuCategory: MenuCategory,
    area: string, location: string, offset: number, time: string, maxParticipants: number,
    estimatedCost: number | null, description: string, venue?: string): Meal {
    const start = new Date(day(offset) + 'T' + time)
    if (start.getTime() <= Date.now()) start.setDate(start.getDate() + 1)
    return { id, hostId, title, menuCategory, area, location, meetAt: start.toISOString(),
      maxParticipants, estimatedCost, description, venue, createdAt, status: 'OPEN', confirmedCount: 0 }
  }

  const meals = [
    meal('pork', 'ji', '삼겹살 같이 드실 분', '삼겹살', '둔산동', '둔산 고깃집 입구', 1, '19:00', 2, 15000,
      '퇴근하고 가볍게 저녁 드실 분을 찾아요. 2인분부터 주문할 수 있는 곳이에요.', 'han'),
    meal('chicken', 'sky', '퇴근 후 닭갈비 어때요?', '닭갈비', '탄방동', '탄방역 2번 출구', 1, '18:30', 4, 13000,
      '매콤한 닭갈비에 볶음밥까지 함께 먹어요.', 'san'),
    meal('bossam', 'da', '보쌈 정식 함께해요', '보쌈', '월평동', '월평역 1번 출구', 1, '19:30', 3, 14000,
      '갓 삶은 보쌈과 따뜻한 된장찌개를 함께 즐겨요.', 'sol'),
    meal('grill', 'sky', '저녁에 든든한 삼겹살', '삼겹살', '갈마동', '갈마역 3번 출구', 0, '18:00', 3, 18000,
      '저녁에 같이 고기 구워 먹을 분을 구해요.'),
    meal('lunch', 'ji', '점심에 보쌈 드실래요?', '보쌈', '둔산동', '시청역 5번 출구', 2, '12:00', 3, null,
      '점심 특선이 있어요. 메뉴는 만나서 정해요.', 'dal'),
    meal('cheese', 'da', '닭갈비에 치즈 추가해요', '닭갈비', '월평동', '월평 닭갈비 앞', 0, '19:00', 2, 16000,
      '반반 메뉴를 나누고 싶어요.', 'moon'),
  ]
  const requests = [['chicken', 'min'], ['chicken', 'da'], ['grill', 'ji']].map(
    ([meetingId, userId], i): Request => ({ id: String(i), meetingId, userId, joinedAt: createdAt, status: 'CONFIRMED' }),
  )
  const messages = ['안녕하세요! 정해 둔 장소에서 만날까요?', '네, 좋아요! 먼저 도착하면 알려 드릴게요.', '감사해요. 그때 뵐게요!']
    .map((content, i) => ({ id: String(i), meetingId: 'chicken', senderId: i === 1 ? 'min' : 'sky',
      content, createdAt: new Date(Date.now() - (3 - i) * 60000).toISOString() }))
  const reads = Object.fromEntries(['sky', 'min', 'da'].map(id => [id + '/chicken', createdAt]))
  return { user: 'min', profiles, meals, requests, messages, notices: [], reads, blocks: [], asked: {} }
}
