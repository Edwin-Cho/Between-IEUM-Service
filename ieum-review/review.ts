import { useSyncExternalStore } from 'react'
import { useMeetingClock } from '../src/features/discovery/useMeetingClock'
import type { MapProvider, Meal, Store } from './contracts'
import { mock, switchUser } from './mock'
import { current, isActive, memberOf } from './rules'

export { resetDemo, switchUser } from './mock'
export { seats, type ReviewDraft } from './rules'

// The one place that decides where data comes from. The demo is the default.
let store = mock
// `account` and `safety` exist only when the store offers them. The demo has pretend people instead of accounts.
export let { auth, bookmarks, chat, help, meetings, notices, account, safety, insights } = mock
/** Exists only in a build with a map key. The demo draws its own map of invented restaurants. */
export let maps: MapProvider | undefined
export async function signOut() {
  if (account) await account.signOut()
  else switchUser('')
}
/** Use another store. Call it before the first screen renders. */
export function connect(next: Store, map?: MapProvider) {
  store = next
  maps = map
  ;({ auth, bookmarks, chat, help, meetings, notices, account, safety, insights } = next)
}
/** Counts a visit for the insights. Never fails and never holds anything up. Does nothing in the demo. */
export function track(...[name, properties]: Parameters<NonNullable<typeof insights>['track']>) {
  void insights?.track(name, properties, snapshot().user || null)
}
export const snapshot = () => store.snapshot()
export const reload = () => store.reload()
export const openRoom = (meetingId: string) => store.openRoom(meetingId)

export function canChat(m: Meal) { return memberOf(snapshot(), m) }

// Soonest first, with finished meals last. Matches the order promised by MeetingRepository.list.
function byTime(a: Meal, b: Meal) {
  return +(a.status === 'CLOSED') - +(b.status === 'CLOSED') || Date.parse(a.meetAt) - Date.parse(b.meetAt)
}

export function useReview() {
  const { meals: rows, unread, ...state } = useSyncExternalStore(store.subscribe, store.snapshot)
  const { user, profiles, requests, messages, notices } = state
  const now = useMeetingClock(rows)
  const meals = rows.map(m => current(m, now)).sort(byTime)
  const person = (id: string) => profiles.find(p => p.id === id)
  const mine = (id: string) => requests.find(p => p.meetingId === id && p.userId === user)
  const joined = (id: string) => !!mine(id) && isActive(mine(id)!)
  return { ...state, meals, person, mine,
    /** Meals to discover. Those of blocked people still open from a direct link. */
    shown: meals.filter(m => !state.blocked.includes(m.hostId)),
    messages: (id: string) => messages.filter(row => row.meetingId === id),
    notices: notices.filter(n => n.userId === user),
    /** Everything on the viewer's own calendar, hosted or joined, except cancelled meals */
    agenda: meals.filter(m => user && m.cancelReason == null && (m.hostId === user || joined(m.id))),
    unread: (m: Meal) => canChat(m) ? unread[m.id] ?? 0 : 0 }
}
