import { MENU_CATALOG } from '../features/recommend/menuCatalog'
import { menuSetPhotoUrl } from '../features/recommend/menuSetPhotos'
import { findRegionByCode } from '../features/regions/regionCatalog'
import { feedRegionFilter } from '../features/regions/feedRegionFilter'
import { feedStatus } from '../features/discovery/feedStatus'
import { localDayKey } from '../features/discovery/calendarModel'
import { sortMeetings } from '../features/discovery/sort'
import type { Meeting, MeetingFilter } from '../types/domain'

// Read-only examples only. Do not pass these IDs to a repository, auth, joins,
// analytics or chat. Official neighborhood labels are not claims about venues.
export const DEMO_MEETING_CASE_COUNT = 100
const REGION_CODES = [
  '1168010100', '1144012400', '1120011400', '1114015500', '1121510500', '1154510300', '1120010700',
  '2623010200', '2635010500', '2711010500', '2820010100', '1221012700', '3017011200', '3114010600',
  '3611010700', '4111113000', '4113510300', '4111710500', '5115011000', '4311311400', '4413310800',
  '5211111700', '4713011000', '4812312700', '5011013700',
] as const

const OCCASIONS = [
  ['동네 책모임 뒤풀이', '최근 읽은 책에서 마음에 남은 장면을 하나씩 이야기해요.'],
  ['혼밥 탈출 식탁', '각자 고른 메뉴를 소개하면서 가볍게 첫인사를 나눠요.'],
  ['사진 산책 뒤 한 끼', '산책에서 재미있었던 풍경을 이야기하며 식사를 나눠요.'],
  ['보드게임 친구 모임', '요즘 즐긴 보드게임을 소개하고 다음에 해볼 게임을 골라요.'],
  ['이사 온 이웃 환영회', '동네에서 산책하거나 쉬기 좋은 곳에 대해 이야기를 나눠요.'],
  ['영화 수다 식탁', '스포일러 없이 최근 본 영화 한 편을 서로 추천해요.'],
  ['그림 그리는 날', '작은 스케치나 관심 있는 그림 이야기를 나누는 자리예요.'],
  ['자전거 동네 한 바퀴', '가볍게 달린 뒤 쉬면서 좋아하는 코스를 이야기해요.'],
  ['신메뉴 탐험대', '낯선 조합도 한 접시씩 나눠 맛보는 모임이에요.'],
  ['산책 친구 한 끼', '식사 후 원하면 근처를 천천히 걸으며 대화를 이어가요.'],
  ['여행 이야기 식탁', '기억에 남는 여행지와 다음에 가보고 싶은 곳을 소개해요.'],
  ['동네 음악 취향 모임', '식사하면서 플레이리스트에 담고 싶은 곡을 한 곡씩 추천해요.'],
  ['조용한 소모임', '짧은 자기소개 뒤 맛과 식감에 대한 이야기를 천천히 나눠요.'],
] as const

function sampleCost(range: string) {
  // Reuse the pictured set's indicative range, never a real restaurant price.
  const matches = /^1인 약 ([\d,]+)~([\d,]+)원$/.exec(range)
  if (!matches) return null
  const values = matches.slice(1).map(x => Number(x.replaceAll(',', '')))
  return Math.round((values[0] + values[1]) / 2_000) * 1_000
}

/** Same local day → same fixtures. Each date remains in the next three weeks even at month/year boundaries. */
export function createDemoMeetingCases(now: Date | number = new Date()): Meeting[] {
  const anchor = new Date(now)
  const at = (days: number, hour: number, minute: number) =>
    new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + days, hour, minute).toISOString()
  return Array.from({ length: DEMO_MEETING_CASE_COUNT }, (_, i): Meeting => {
    const region = findRegionByCode(REGION_CODES[i % REGION_CODES.length])
    if (!region || region.level !== 'neighborhood') throw new Error('예시 모임의 법정동 코드를 확인하세요.')
    const menu = MENU_CATALOG[(i * 7) % MENU_CATALOG.length]
    const round = Math.floor(i / MENU_CATALOG.length)
    const mealTime = menu.mealTimes[round % menu.mealTimes.length]
    const party = menu.partySizes[round % menu.partySizes.length]
    const max = party === '2' ? 2 : party === '3-4' ? 3 + (i % 2) : 5 + (i % 2)
    const full = (i + Math.floor(i / REGION_CODES.length)) % 5 === 0
    const [occasion, note] = OCCASIONS[i % OCCASIONS.length]
    const serial = String(i + 1).padStart(3, '0')
    const area = region.name.split(' ').slice(-2).join(' ')
    return {
      id: 'demo-case-' + serial,
      hostId: 'example-host-' + serial,
      title: area + ' ' + occasion,
      menuCategory: menu.category, menuName: menu.dishName, menuPhotoUrl: menuSetPhotoUrl(menu.id),
      regionCode: region.code, location: region.name + ' · 가상 모임 장소',
      meetAt: at(1 + ((i * 5) % 21), mealTime === 'LUNCH' ? 12 : mealTime === 'LATE_NIGHT' ? 20 : 18, (i % 4) * 15),
      maxParticipants: max, confirmedCount: full ? max - 1 : i % (max - 1), status: full ? 'FULL' : 'OPEN',
      description: note + ' 예시 메뉴는 ' + menu.dishName + '예요. 실제 모집이나 식당 예약이 아닌 가상 사례예요.',
      estimatedCost: sampleCost(menu.costRange), createdAt: at(-1 - i % 4, 9, 0),
    }
  })
}

/** Read-only public-gallery filters: share official region hierarchy, civil date,
 * host-seat and clock semantics with the real feed. No CLOSED cases are exposed. */
export function filterDemoMeetingCases(
  meetings: readonly Meeting[], filters: MeetingFilter = {}, now: Date | number = new Date(),
): Meeting[] {
  const clock = new Date(now)
  const region = feedRegionFilter(filters.location)
  const query = filters.query?.trim().toLowerCase()
  const matching = meetings.flatMap(m => {
    const status = feedStatus(m, clock.getTime())
    if (status === 'CLOSED' || (filters.status && filters.status !== status) ||
      (filters.menuCategory && filters.menuCategory !== m.menuCategory) ||
      (region && !region.matches(m.regionCode, m.location)) ||
      (filters.date && filters.date !== localDayKey(new Date(m.meetAt)))) return []
    if (query && ![m.title, m.description, m.menuCategory, m.menuName, m.location].join(' ').toLowerCase().includes(query)) return []
    return [status === m.status ? m : { ...m, status }]
  })
  return sortMeetings(matching, clock)
}