// What this app needs beyond the team's contract in src/services/types.ts.
// Screens read one Snapshot through useReview() and write through a Store. mock.ts and server.ts both provide one.
import type { AnalyticsRepository, AuthRepository, ChatConnectionStatus, ChatRepository, MeetingRepository } from '../src/services/types'
import type { Meeting, MeetingParticipant, MenuCategory, Message, Profile } from '../src/types/domain'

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

/** What the screens show. A store replaces the whole object on every change. */
export interface Snapshot {
  user: string
  profiles: Profile[]
  meals: Meal[]
  requests: Request[]
  messages: Message[]
  notices: Notice[]
  /** Bookmarked meals of this viewer, newest first */
  saved: string[]
  /** People this viewer blocked. Nobody sees who blocked them. */
  blocked: string[]
  /** Unread messages of this viewer, by meeting */
  unread: Record<string, number>
  /** 'failed' means there is nothing to show yet. A later failure keeps the old content and sets `problem`. */
  phase: 'loading' | 'ready' | 'failed'
  problem: { text: string; retry?: boolean } | null
  /** The viewer has not agreed to the current terms yet. Never set in the demo. */
  mustAgree?: boolean
  /** Answers to own questions that were not seen yet */
  answers?: number
  /** Live connection of each open chat room. Empty when messages need no connection. */
  rooms: Record<string, ChatConnectionStatus>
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

/** Sign-in help that AuthRepository lacks. Codes are typed in, so an email link never carries a login. */
export interface AccountRepository {
  resend(email: string): Promise<void>
  confirm(email: string, code: string): Promise<void>
  /** Gives the same answer for unknown addresses. */
  requestReset(email: string): Promise<void>
  /** Leaves the person signed in here, and signed out everywhere else. */
  resetPassword(email: string, code: string, password: string): Promise<void>
  /** Whether the person signed in confirmed their age and agreed to the current terms */
  agreed(): Promise<boolean>
  agree(): Promise<void>
  /** Deletes the account for good, and signs out. Meals to come are cancelled, and past ones stay for the others without a name. */
  remove(password: string): Promise<void>
}
export interface Report {
  meetingId: string
  reason: 'no_show' | 'harassment' | 'unsafe' | 'spam' | 'other'
  details?: string
  /** Without a person or message, the report is about the meal and its host. */
  userId?: string
  messageId?: string
}
/** A question to the people who run IEUM. The answer appears in the app, never by email. */
export interface Inquiry {
  id: string
  topic: 'account' | 'privacy' | 'appeal' | 'bug' | 'other'
  content: string
  createdAt: string
  answer?: string
  answeredAt?: string
}
export interface HelpRepository {
  /** Newest first. Visitors see what was sent from this browser. Whoever lists has seen the answers. */
  list(): Promise<Inquiry[]>
  send(topic: Inquiry['topic'], content: string): Promise<void>
}
export interface SafetyRepository {
  blocked(): Promise<string[]>
  /** Ends open requests between the two. The other person is not told. */
  block(userId: string): Promise<void>
  unblock(userId: string): Promise<void>
  report(report: Report): Promise<void>
}

export interface Point { lat: number; lng: number }
/** A station or neighbourhood to look around. The address tells two of the same name apart. */
export interface Spot extends Point { name: string; address: string }
export interface Restaurant extends Point {
  id: string
  name: string
  menu: MenuCategory
  /** For people, such as "한식 · 보쌈" */
  kind: string
  address: string
  /** Written like the neighbourhood of a meal */
  area: string
  /** Metres in a straight line */
  distance: number
  /** Its page at the map provider, with opening times */
  url: string
}
/** Real restaurants. Shown and forgotten, never saved. Every method can fail with a text for people. */
export interface MapProvider {
  /** Best match first */
  find(text: string): Promise<Spot[]>
  /** Nearest first. Pages start at 1. */
  restaurants(around: Point, page: number): Promise<{ list: Restaurant[]; more: boolean }>
  /** Tells when the person moved the map, and when the zoom changed for any reason. */
  draw(box: HTMLElement, center: Point, on: { move(): void; zoom(): void }): Promise<Drawing>
}
export interface Drawing {
  fit(points: Point[]): void
  pin(node: HTMLElement, at: Point): { front(on: boolean): void; remove(): void }
  zoom(step: 1 | -1): void
  /** Metres in one pixel */
  scale(): number
  center(): Point
}

export interface Store {
  snapshot(): Snapshot
  subscribe(listener: () => void): () => void
  /** Never rejects. A failure is reported in the snapshot. */
  reload(): Promise<void>
  /** Keeps one chat room up to date until the returned function is called. */
  openRoom(meetingId: string): () => void
  auth: Pick<AuthRepository, 'updateProfile'>
  meetings: HostRepository & Pick<MeetingRepository, 'create' | 'getById' | 'update' | 'requestJoin' | 'cancelJoin' | 'setParticipantStatus'>
  chat: ChatReadRepository & Pick<ChatRepository, 'listMessages' | 'sendMessage'>
  notices: NoticeRepository
  bookmarks: BookmarkRepository
  /** Real usage figures. Absent in the demo, which shows invented ones. */
  insights?: AnalyticsRepository
  /** Absent in the demo, which has pretend people instead. */
  account?: Omit<AccountRepository, 'agreed'> & Pick<AuthRepository, 'signIn' | 'signOut'> & {
    /** Only for someone who ticked both boxes. The agreement is saved at their first login.
     *  False when the address has to be confirmed with a code first */
    signUp(email: string, password: string, nickname: string): Promise<boolean>
    /** The person left the reset form. If their code was already accepted, they are signed in with the old password unchanged. */
    leaveReset(): void
  }
  help: HelpRepository
  /** The list itself is `blocked` in the snapshot. */
  safety?: Omit<SafetyRepository, 'blocked'>
}
