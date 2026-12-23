// A local PostgreSQL inside Node (PGlite), dressed up like a Supabase project. Synthetic data only, nothing is contacted.
// It cannot show what happens when two people act at the same moment, and has no real login or live chat.
// See integration/ for those. PGlite is installed outside the team app: IEUM_PGLITE=<folder with its package.json>
import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const folder = process.env.IEUM_PGLITE || fileURLToPath(new URL('../../../.dbtest', import.meta.url))
const from = createRequire(pathToFileURL(folder + '/package.json'))
const { PGlite } = await import(pathToFileURL(from.resolve('@electric-sql/pglite')))
const { pgcrypto } = await import(pathToFileURL(from.resolve('@electric-sql/pglite/contrib/pgcrypto')))

const team = new URL('../../supabase/', import.meta.url), ours = new URL('../database/', import.meta.url)
export const read = async (path, base = ours) => (await readFile(new URL(path, base), 'utf8')).replaceAll('\r\n', '\n')
export const original = async () => [await read('migrations/001_init.sql', team), await read('migrations/002_funnel_sessions.sql', team)]
export const seed = () => read('seed.sql', team)
export const names = (await readdir(new URL('proposals/', ours))).sort()

// Supabase runs migrations as a role that is no superuser but passes row level security, so ours do too.
// `open` repeats older Supabase projects, which let visitors touch every new table unless a migration says otherwise.
const supabase = open => `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create role migrator nologin nosuperuser bypassrls;
  create schema auth; create schema extensions; create extension pgcrypto schema extensions;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text unique, encrypted_password text, email_confirmed_at timestamptz,
    raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create table auth.identities (
    id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users on delete cascade,
    identity_data jsonb not null, provider text not null, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
    unique (provider_id, provider));
  create function auth.uid() returns uuid language sql stable as
    $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as
    $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
  grant usage on schema auth, extensions to anon, authenticated, service_role, migrator;
  grant all on auth.users, auth.identities to migrator;
  alter schema public owner to migrator;
  grant create on database postgres to migrator;
  create publication supabase_realtime; alter publication supabase_realtime owner to migrator;
  ${open ? `alter default privileges for role migrator in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges for role migrator in schema public grant all on functions to anon, authenticated, service_role;` : ''}`

/** `empty` leaves out the team's tables too, like a project that was just created. */
export async function start({ proposals = names, open = true, empty = false } = {}) {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec(supabase(open))
  const migrate = async sql => {
    await db.exec('set role migrator')
    try { await db.exec(sql) } catch (e) { await db.exec('rollback'); throw e } finally { await db.exec('reset role') }
  }
  if (!empty) for (const sql of await original()) await migrate(sql)
  if (!empty) for (const name of proposals) await migrate(await read('proposals/' + name))

  const admin = async (sql, values) => (await db.query(sql, values)).rows
  /** Run one statement the way the API does: as `authenticated` for a person (or the whole content of a login), as `anon` for null. */
  const as = (user, sql, values) => db.transaction(async tx => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ role: 'authenticated', ...typeof user === 'string' ? { sub: user } : user }) : ''])
    await tx.exec('set local role ' + (user ? 'authenticated' : 'anon'))
    return (await tx.query(sql, values)).rows
  })

  let count = 0
  async function person(nickname = '이웃' + ++count, email = crypto.randomUUID() + '@synthetic.invalid') {
    const id = crypto.randomUUID()
    await admin(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, email, nickname ? { nickname } : {}])
    return id
  }
  const soon = (hours = 24) => new Date(Date.now() + hours * 36e5).toISOString()
  async function meeting(host, { seats = 4, at = soon(), title = '저녁 같이 먹어요', location = '둔산동 · 시청역 5번 출구', cost = 12000 } = {}) {
    const [row] = await as(host, `insert into meetings (host_id, title, menu_category, location, meet_at, max_participants, description, estimated_cost)
      values ($1, $2, '전골', $3, $4, $5, '', $6) returning id`, [host, title, location, at, seats, cost])
    return row.id
  }
  const apply = (user, id) => as(user, 'insert into meeting_participants (meeting_id, user_id) values ($1, $2)', [id, user])
  const move = (actor, id, user, status) =>
    as(actor, 'update meeting_participants set status = $3 where meeting_id = $1 and user_id = $2 returning status', [id, user, status])
  async function guest(id, host, status = 'CONFIRMED') {
    const user = await person()
    await apply(user, id)
    if (status === 'CONFIRMED') await move(host, id, user, status)
    return user
  }
  const say = async (user, id, content = '안녕하세요') =>
    (await as(user, 'insert into messages (meeting_id, sender_id, content) values ($1, $2, $3) returning id', [id, user, content]))[0].id
  const row = async id => (await admin('select * from meetings where id = $1', [id]))[0]
  const request = async (id, user) => (await admin('select * from meeting_participants where meeting_id = $1 and user_id = $2', [id, user]))[0]
  return { db, admin, as, migrate, person, meeting, apply, move, guest, say, row, request, soon, close: () => db.close() }
}
export const denied = { code: '42501' }
