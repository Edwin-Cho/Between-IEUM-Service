/** Pure Gregorian calendar arithmetic. The URL is a civil date, never a UTC instant. */
export const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const

function utcDay(key: string): Date {
  return new Date(key + 'T12:00:00.000Z')
}
const keyOf = (date: Date): string => date.toISOString().slice(0, 10)
export function validCivilDate(key: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(key)) return false
  const date = utcDay(key)
  return Number.isFinite(date.getTime()) && keyOf(date) === key
}
/** Today's key uses the SAME local clock as the meeting form, cards, and repositories. */
export function localDayKey(date: Date): string {
  return [String(date.getFullYear()).padStart(4, '0'), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}
export const dayOfWeek = (day: string): number => utcDay(day).getUTCDay()
export const firstOfMonth = (day: string): string => day.slice(0, 7) + '-01'
export function stepDay(day: string, distance: number): string {
  const date = utcDay(day)
  date.setUTCDate(date.getUTCDate() + distance)
  return date.getUTCFullYear() < 1000 ? '1000-01-01' : date.getUTCFullYear() > 9999 ? '9999-12-31' : keyOf(date)
}
export function daysInMonth(day: string): number {
  const date = utcDay(firstOfMonth(day))
  date.setUTCMonth(date.getUTCMonth() + 1, 0)
  return date.getUTCDate()
}
export function stepMonth(day: string, distance: number): string {
  const date = utcDay(firstOfMonth(day))
  date.setUTCMonth(date.getUTCMonth() + distance)
  if (date.getUTCFullYear() < 1000 || date.getUTCFullYear() > 9999) return day
  date.setUTCDate(Math.min(Number(day.slice(-2)), daysInMonth(keyOf(date))))
  return keyOf(date)
}
export const monthLabel = (day: string): string => Number(day.slice(0,4)) + '년 ' + Number(day.slice(5,7)) + '월'
export const fullDayLabel = (day: string): string => monthLabel(day) + ' ' + Number(day.slice(-2)) + '일 ' + WEEKDAYS[dayOfWeek(day)] + '요일'
export function monthSlots(day: string): (string | null)[] {
  const first = firstOfMonth(day)
  const leading = dayOfWeek(first)
  const count = daysInMonth(day)
  return Array.from({ length: Math.ceil((leading + count) / 7) * 7 }, (_, i) =>
    i >= leading && i < leading + count ? stepDay(first, i - leading) : null)
}
