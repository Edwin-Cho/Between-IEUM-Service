import type { Meal, Terms } from './contracts'
import { dateInput, day } from './fixtures'

// Meals carry no end time. Two starts closer than this are hard to attend together.
const NEAR = 2 * 60 * 60 * 1000

export function clashes(agenda: Meal[], at: number, except?: string) {
  return agenda.filter(m => m.id !== except && m.status !== 'CLOSED' && Math.abs(Date.parse(m.meetAt) - at) < NEAR)
}

const terms = ['meetAt', 'location', 'estimatedCost'] as const
/** The values in `before` that no longer hold. */
export function outdated(before: Partial<Terms>, now: Terms): Partial<Terms> {
  // Compare moments, not text. Servers may write the same time in another format.
  const same = (key: keyof Terms) => key === 'meetAt' ? Date.parse(before.meetAt!) === Date.parse(now.meetAt)
    : (before[key] ?? null) === (now[key] ?? null)
  return Object.fromEntries(terms.filter(key => key in before && !same(key))
    .map(key => [key, before[key] ?? null]))
}

export function price(value?: number | null) { return value == null ? '비용 미정' : value.toLocaleString('ko-KR') + '원' }

export function whenText(iso: string) {
  const date = new Date(iso)
  const offset = [day(0), day(1), day(2)].indexOf(dateInput(date))
  const daytime = ['오늘', '내일', '모레'][offset] ?? date.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
  const hours = date.getHours()
  return `${daytime} ${hours < 12 ? '오전' : '오후'} ${hours % 12 || 12}시${date.getMinutes() ? ' ' + date.getMinutes() + '분' : ''}`
}
