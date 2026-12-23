// What the team's adapter lacks, for a database with all proposals from database/proposals.
// Not connected: nothing in this app calls it, and the type import below is removed when building.
// Later: connect(createServerStore(team, createSupabaseExtras(client)))
import type { SupabaseClient } from '@supabase/supabase-js'
import { placeOf } from '../src/features/discovery/format'
import type { Inquiry, Notice, Request } from './contracts'
import { TERMS } from './terms'
import type { Extras } from './server'

interface Failure { code?: string; name?: string; status?: number; message: string }
interface MealRow { id: string; location: string; confirmed_count: number; cancelled_at: string | null }
interface RequestRow { id: string; meeting_id: string; user_id: string; status: Request['status']; joined_at: string; ended: string | null }
interface NoticeRow { id: string; user_id: string; meeting_id: string; kind: Notice['kind']; actor_id: string | null
  before: Notice['before'] | null; created_at: string; read_at: string | null }
interface MessageRow { id: string; meeting_id: string; sender_id: string; content: string; created_at: string }
interface InquiryRow { id: string; topic: Inquiry['topic']; content: string; answer: string | null; created_at: string; answered_at: string | null }
interface Activity { notices: NoticeRow[]; reasons: Record<string, string>; saved: string[]; unread: Record<string, number> }

const nothing: Activity = { notices: [], reasons: {}, saved: [], unread: {} }
const later = '잠시 후 다시 시도해 주세요.'
const offline = (e: Failure) => e.name === 'AuthRetryableFetchError' || /fetch|network/i.test(e.message)
function explain(e: Failure, text: string) {
  if (e.code === 'P0001') return e.message // Written for people, in the database functions
  if (e.code === '42501') return '이 작업을 할 권한이 없어요.'
  if (e.code?.startsWith('PGRST30')) return '로그인이 만료됐어요. 다시 로그인해 주세요.'
  return offline(e) ? '인터넷 연결을 확인하고 다시 시도해 주세요.' : text
}
/** Numbers of the questions sent from this browser without a login. Whoever knows such a number can read the answer. */
const visitor = {
  key: 'ieum.review.asked.v1',
  read(): string[] {
    try {
      const ids: unknown = JSON.parse(localStorage.getItem(visitor.key) ?? '[]')
      return Array.isArray(ids) ? ids.filter(id => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) : []
    } catch { return [] }
  },
  save(ids: string[]) { try { localStorage.setItem(visitor.key, JSON.stringify(ids.slice(0, 20))) } catch { /* The question was sent anyway. */ } },
}
async function ask<T>(query: PromiseLike<{ data: unknown; error: Failure | null }>, text = later) {
  const { data, error } = await query
  if (error) throw Error(explain(error, text))
  return data as T
}

export function createSupabaseExtras(client: SupabaseClient): Extras {
  const sent = new Map<string, number>()
  /** Never tells whether an address has an account. Only problems that affect every address are reported. */
  async function mail(email: string, send: (email: string) => Promise<{ error: Failure | null }>) {
    const to = email.trim().toLowerCase()
    if (Date.now() - (sent.get(to) ?? 0) < 60_000) throw Error('메일은 1분에 한 번 보낼 수 있어요.')
    const { error } = await send(to)
    if (error?.status === 429) throw Error('메일 요청이 많아요. ' + later)
    if (error && (offline(error) || !error.status || error.status >= 500)) throw Error(explain(error, '메일을 보내지 못했어요. ' + later))
    sent.set(to, Date.now())
  }
  async function verify(email: string, code: string, type: 'email' | 'recovery') {
    const { error } = await client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type })
    if (error) throw Error(error.status === 429 ? later : explain(error, '코드가 맞지 않거나 만료됐어요. 새 코드를 받아 주세요.'))
  }
  let recovering = ''

  return {
    async currentUser() {
      const { data, error } = await client.auth.getUser()
      if (data.user) return { id: data.user.id, email: data.user.email ?? '' }
      if (!error || error.name === 'AuthSessionMissingError') return null
      if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) {
        // The server no longer accepts this login, so remove it from the browser.
        await client.auth.signOut({ scope: 'local' })
        return null
      }
      throw Error(explain(error, '로그인 상태를 확인하지 못했어요. ' + later))
    },

    async load(userId) {
      const [meals, rows, mine] = await Promise.all([
        ask<MealRow[]>(client.from('meetings').select('id, location, confirmed_count, cancelled_at'), '모임 정보를 불러오지 못했어요.'),
        userId ? ask<RequestRow[]>(client.from('meeting_participants').select('id, meeting_id, user_id, status, joined_at, ended'), '참여 정보를 불러오지 못했어요.') : [],
        userId ? ask<Activity>(client.rpc('get_my_activity'), '소식을 불러오지 못했어요.') : nothing,
      ])
      const now = new Map(meals.map(m => [m.id, m.location]))
      return {
        seats: Object.fromEntries(meals.map(m => [m.id, m.confirmed_count])),
        cancelled: Object.fromEntries(meals.filter(m => m.cancelled_at).map(m => [m.id, mine.reasons[m.id] ?? ''])),
        requests: rows.map(r => ({ id: r.id, meetingId: r.meeting_id, userId: r.user_id, status: r.status, joinedAt: r.joined_at,
          ended: r.ended === 'declined' || r.ended === 'removed' ? r.ended : undefined })),
        notices: mine.notices.map(n => {
          const before = { ...n.before }
          // Name the neighbourhood too when only that changed.
          if (before.location && placeOf(before.location) !== placeOf(now.get(n.meeting_id) ?? '')) before.location = placeOf(before.location)
          return { id: n.id, userId: n.user_id, meetingId: n.meeting_id, kind: n.kind, actorId: n.actor_id ?? '',
            before: n.before ? before : undefined, createdAt: n.created_at, readAt: n.read_at }
        }),
        saved: mine.saved,
        unread: mine.unread,
      }
    },

    async people(ids) {
      const parts = Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200))
      const found = await Promise.all(parts.map(part => ask<{ id: string; nickname: string }[]>(client.rpc('get_public_profiles', { p_ids: part }), '이웃 정보를 불러오지 못했어요.')))
      return found.flat()
    },
    version: () => ask<string>(client.rpc('get_activity_version')),

    host: { cancel: (id, reason) => ask(client.rpc('cancel_meeting', { p_meeting_id: id, p_reason: reason }), '모임을 취소하지 못했어요.') },
    notices: { markRead: (_, ids) => ask(client.rpc('mark_notices_read', { p_ids: ids })) },
    subscribe(id, onMessage, onStatus) {
      onStatus?.('connecting')
      let slow: ReturnType<typeof setTimeout> | undefined
      const channel = client.channel('messages:' + id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'meeting_id=eq.' + id }, ({ new: row }) => {
          const m = row as MessageRow
          onMessage({ id: m.id, meetingId: m.meeting_id, senderId: m.sender_id, content: m.content, createdAt: m.created_at })
        })
        // SUBSCRIBED comes first. After a quiet time the database starts to listen up to three seconds later, and says so here.
        .on('system', {}, ({ extension, status }: { extension?: string; status?: string }) => {
          if (extension !== 'postgres_changes') return
          clearTimeout(slow)
          onStatus?.(status === 'ok' ? 'live' : 'closed')
        })
        .subscribe(status => {
          clearTimeout(slow)
          if (status === 'SUBSCRIBED') slow = setTimeout(() => onStatus?.('closed'), 15_000)
          else onStatus?.('closed')
        })
      return () => {
        clearTimeout(slow)
        void client.removeChannel(channel)
      }
    },
    readChat: (id, last) => ask(client.rpc('mark_chat_read', { p_meeting_id: id, p_message_id: last ?? null })),
    bookmarks: {
      async set(userId, id, saved) {
        const { error } = saved ? await client.from('bookmarks').insert({ user_id: userId, meeting_id: id })
          : await client.from('bookmarks').delete().eq('user_id', userId).eq('meeting_id', id)
        // Already saved, or saved by a guest before the meal was removed: nothing left to do.
        if (error && !['23505', '23503', '22P02'].includes(error.code)) throw Error(explain(error, '북마크를 저장하지 못했어요.'))
      },
    },

    safety: {
      blocked: async () => (await ask<{ blocked_id: string }[]>(client.from('blocks').select('blocked_id'))).map(row => row.blocked_id),
      block: id => ask(client.rpc('block_person', { p_user: id }), '차단하지 못했어요.'),
      unblock: id => ask(client.from('blocks').delete().eq('blocked_id', id), '차단을 풀지 못했어요.'),
      report: r => ask(client.rpc('report_problem', { p_meeting_id: r.meetingId, p_reason: r.reason, p_details: r.details ?? '',
        p_user: r.userId ?? null, p_message_id: r.messageId ?? null }), '신고를 보내지 못했어요.'),
    },

    help: {
      news: async () => (await ask<unknown[]>(client.from('inquiries').select('id').eq('state', 'answered'))).length,
      async list() {
        const ids = visitor.read()
        const rows = await ask<InquiryRow[]>(client.rpc('get_inquiries', { p_ids: ids }), '보낸 문의를 불러오지 못했어요.')
        if (ids.length) visitor.save(ids.filter(id => rows.some(row => row.id === id))) // The others are past their period.
        return rows.map(r => ({ id: r.id, topic: r.topic, content: r.content, createdAt: r.created_at, answer: r.answer ?? undefined, answeredAt: r.answered_at ?? undefined }))
      },
      async send(topic, content) {
        const { data } = await client.auth.getSession()
        const id = await ask<string>(client.rpc('send_inquiry', { p_topic: topic, p_content: content }), '문의를 보내지 못했어요. ' + later)
        if (!data.session) visitor.save([id, ...visitor.read()])
      },
    },

    account: {
      resend: email => mail(email, to => client.auth.resend({ type: 'signup', email: to })),
      confirm: (email, code) => verify(email, code, 'email'),
      requestReset: email => mail(email, to => client.auth.resetPasswordForEmail(to)),
      async resetPassword(email, code, password) {
        // A code works once. After a refused password, only the password is sent again.
        if (recovering !== email) await verify(email, code, 'recovery')
        recovering = email
        const { error } = await client.auth.updateUser({ password })
        if (error?.code === 'same_password') throw Error('지금과 다른 비밀번호를 적어 주세요.')
        if (error?.code === 'weak_password') throw Error('더 길고 추측하기 어려운 비밀번호를 적어 주세요.')
        if (error?.name === 'AuthSessionMissingError') recovering = ''
        if (error) throw Error(explain(error, '비밀번호를 바꾸지 못했어요. ' + later))
        recovering = ''
        await client.auth.signOut({ scope: 'others' }) // The password is changed even if this fails.
      },
      agreed: async () => (await ask<unknown[]>(client.from('agreements').select('version').eq('version', TERMS), '약관 동의를 확인하지 못했어요. ' + later)).length > 0,
      agree: () => ask(client.rpc('agree_to_terms', { p_version: TERMS }), '동의를 저장하지 못했어요. ' + later),
      async remove(password) {
        const { data } = await client.auth.getSession()
        const email = data.session?.user.email
        if (!email) throw Error('로그인이 만료됐어요. 다시 로그인해 주세요.')
        // The database accepts this only right after a login.
        const { error } = await client.auth.signInWithPassword({ email, password })
        if (error) throw Error(error.code === 'invalid_credentials' ? '비밀번호가 맞지 않아요.' : explain(error, later))
        await ask(client.rpc('delete_my_account'), '계정을 삭제하지 못했어요. ' + later)
        await client.auth.signOut({ scope: 'local' })
      },
    },
  }
}
