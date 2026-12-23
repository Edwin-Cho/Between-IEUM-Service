// What this app needs beyond the team's contract in src/services/types.ts.
// Screens read one Snapshot through useReview() and write through these async methods and the team's own.
// A server version replaces review.ts behind the same shapes. Screens and components stay as they are.
import type { Meeting, MeetingParticipant, Message, Profile } from '../src/types/domain'

/** A cancelled meal stays CLOSED, which the team's code and database already treat as final. */
export type Meal = Meeting & { area: string; venue?: string; cancelReason?: string }
/** The team's CANCELLED status, plus who ended it. Absent when the diner withdrew. */
export type Request = MeetingParticipant & { ended?: 'declined' | 'removed' }
/** The details a diner agreed to. Changing one of these is worth a notice. */
export type Terms = Pick<Meeting, 'meetAt' | 'location' | 'estimatedCost'>

/** Created by the data layer as a result of an action, never by a screen. Open requests are read from participants. */
export interface Notice {
  id: string
  userId: string
  meetingId: string
  kind: 'approved' | 'declined' | 'removed' | 'changed' | 'cancelled' | 'left'
  actorId: string
  /** Earlier values, for kind 'changed' */
  before?: Partial<Terms>
  createdAt: string
  readAt: string | null
}

export interface Snapshot {
  user: string
  profiles: Profile[]
  meals: Meal[]
  requests: Request[]
  messages: Message[]
  notices: Notice[]
  /** Last read message time by `user/meeting` */
  reads: Record<string, string>
}

export interface HostRepository {
  /** Host only, before the start. Tells everyone who applied or joined. */
  cancel(meetingId: string, reason: string): Promise<void>
}
export interface NoticeRepository {
  markRead(userId: string, ids: string[]): Promise<void>
}
export interface ChatReadRepository {
  markRead(meetingId: string, userId: string): Promise<void>
}
export interface BookmarkRepository {
  /** An empty userId is a guest on this device. Logging in moves guest bookmarks into the account. */
  set(userId: string, meetingId: string, saved: boolean): Promise<void>
}
