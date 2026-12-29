import type { Meeting, MeetingStatus } from '../../types/domain'
import { feedStatus } from '../discovery/feedStatus'
import { findRegionByCode, findRegionByName } from '../regions/regionCatalog'

const DAY = 86_400_000
const KST = 9 * 60 * 60_000

export const DEFAULT_MEETING_INSIGHT_FILTERS = { period: '', status: '', category: '', region: '' }
export type MeetingInsightFilters = typeof DEFAULT_MEETING_INSIGHT_FILTERS
export const UNKNOWN_REGION = '지역 미분류'

/** Do not turn a legacy place/address or a personal note into a filter label. */
export function insightRegion(m: Pick<Meeting, 'regionCode' | 'location'>): string {
  const coded = m.regionCode ? findRegionByCode(m.regionCode) : null
  if (coded) return coded.name
  const regionOnly = m.location.split(' · ', 1)[0].trim()
  return (regionOnly && findRegionByName(regionOnly)?.name) || UNKNOWN_REGION
}

/** Cohort based on the visible listing snapshot, not raw events, joins or members.
 * All date boundaries are calendar days in Korea; a refresh obtains a new anchor. */
export function meetingInsightSnapshot(meetings: Meeting[], filters: MeetingInsightFilters, now: number) {
  const anchor = Math.floor((now + KST) / DAY)
  const rows = meetings.filter(m => {
    const day = Math.floor((Date.parse(m.meetAt) + KST) / DAY) - anchor
    if (filters.period === 'today' && day !== 0) return false
    if (filters.period === 'next7' && !(day >= 0 && day < 7)) return false
    if (filters.period === 'last7' && !(day > -7 && day <= 0)) return false
    return (!filters.status || filters.status === feedStatus(m, now))
      && (!filters.category || filters.category === m.menuCategory)
      && (!filters.region || filters.region === insightRegion(m))
  })
  const counts: Record<MeetingStatus, number> = { OPEN: 0, FULL: 0, CLOSED: 0 }
  let seats = 0
  for (const m of rows) {
    const status = feedStatus(m, now)
    counts[status]++
    if (status === 'OPEN') seats += Math.max(0, m.maxParticipants - m.confirmedCount - 1)
  }
  return { rows, counts, seats, openRows: rows.filter(m => feedStatus(m, now) === 'OPEN') }
}
