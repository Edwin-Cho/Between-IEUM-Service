// The proposals on existing data, their rollback, and proof that the original schema really has the problems they fix.
// From the repository root: node --test ieum-review/tests/database-upgrade.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { names, read, seed, start } from './postgres.mjs'

async function using(options, work) {
  const d = await start(options)
  try { await work(d) } finally { await d.close() }
}
/** Everything a rollback has to bring back, with rights as they work out for each role. */
const catalog = async ({ admin }) => Object.fromEntries(await Promise.all(Object.entries({
  columns: `select table_schema || '.' || table_name || '.' || column_name as k, concat_ws(' ', data_type, is_nullable, column_default) as v from information_schema.columns
    where table_schema in ('public', 'private')`,
  constraints: `select conrelid::regclass || ' ' || conname as k, pg_get_constraintdef(oid) || convalidated as v from pg_constraint where connamespace = 'public'::regnamespace and contype <> 'n'`,
  indexes: `select indexname as k, indexdef as v from pg_indexes where schemaname in ('public', 'private')`,
  functions: `select p.oid::regprocedure::text as k, pg_get_functiondef(p.oid) as v from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')`,
  triggers: `select tgrelid::regclass || ' ' || tgname as k, pg_get_triggerdef(oid) as v from pg_trigger where not tgisinternal`,
  policies: `select tablename || ' ' || policyname as k, concat_ws(' ', cmd, roles, qual, with_check) as v from pg_policies`,
  published: `select tablename as k, attnames::text as v from pg_publication_tables`,
  rights: `select concat_ws(' ', r, p, c.relname, a.attname) as k, true as v from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'references']) p,
    pg_class c join pg_attribute a on a.attrelid = c.oid and attnum > 0 and not attisdropped
    where relnamespace = 'public'::regnamespace and relkind = 'r' and has_column_privilege(r, c.oid, a.attnum, p)
    union all select concat_ws(' ', r, p, relname), true from unnest(array['anon', 'authenticated']) r, unnest(array['delete', 'truncate', 'trigger']) p, pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and has_table_privilege(r, oid, p)
    union all select concat_ws(' ', r, 'execute', p.oid::regprocedure), true from unnest(array['anon', 'authenticated']) r, pg_proc p
    where pronamespace = 'public'::regnamespace and has_function_privilege(r, p.oid, 'execute')`,
}).map(async ([part, sql]) => [part, Object.fromEntries((await admin(sql)).map(r => [r.k, r.v]).sort(([a], [b]) => a < b ? -1 : 1))])))

const rows = ({ admin }, sql) => admin(sql).then(r => JSON.stringify(r))
const people = `select id, status, meeting_id, user_id, joined_at from meeting_participants order by id`
const meals = `select id, host_id, title, status, meet_at, location, max_participants, estimated_cost, created_at from meetings order by id`

test('the original schema really has the problems from the audit', () => using({ proposals: [] }, async d => {
  const { as, admin } = d, host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host, 'PENDING')
  await d.move(user, id, user, 'CANCELLED')
  await d.move(host, id, user, 'CONFIRMED')
  assert.equal((await d.request(id, user)).status, 'CONFIRMED', '3: approved after withdrawing')
  await admin(`update meetings set meet_at = now() - interval '1 hour' where id = $1`, [id])
  const late = await d.meeting(host), waiting = await d.guest(late, host, 'PENDING')
  await admin(`update meetings set meet_at = now() - interval '1 hour', status = 'CLOSED' where id = $1`, [late])
  await d.move(host, late, waiting, 'CONFIRMED')
  assert.equal((await d.request(late, waiting)).status, 'CONFIRMED', '4: approved after closing')
  await as(host, `update meetings set status = 'OPEN' where id = $1`, [late])
  assert.equal((await d.row(late)).status, 'OPEN', '5: reopened')
  const visitor = await as(null, 'select * from profiles')
  assert.ok(visitor.length >= 2 && 'trust_score' in visitor[0], '7: whole profiles are public')
  const stranger = await d.person('', 'private.name@synthetic.invalid')
  assert.equal((await admin('select nickname from profiles where id = $1', [stranger]))[0].nickname, 'private.name', '7: email as nickname')
  assert.ok((await as(stranger, 'select user_id from meeting_participants')).length, '8: a stranger sees who takes part')
  await as(host, `insert into messages (meeting_id, sender_id, content, created_at) values ($1, $2, 'old', '2001-01-01')`, [late, host])
  await as(null, `insert into analytics_events (session_id, event_name) select 'x', 'page_view' from generate_series(1, 5000)`)
  assert.equal((await as(host, 'delete from meetings where id = $1 returning 1', [late])).length, 1, '6: deleted')
  assert.equal((await admin('select 1 from messages')).length, 0, '6: the chat went with it')
}))

// By number, and in the order that database/README.md recommends for the live project.
const live = ['01', '03', '04', '02', '05', '06', '07'].map(n => names.find(name => name.startsWith(n)))
for (const [open, order, back] of [[true, names, [...names].reverse()], [false, live, ['07', '06', '05', '04', '02', '03', '01'].map(n => names.find(name => name.startsWith(n)))]])
  test(`upgrade and rollback on sample data (${open ? 'by number, open' : 'as recommended, closed'} default rights)`, () => using({ proposals: [], open }, async d => {
  await d.migrate(await seed())
  // Seed people have no login name of their own. Give one an email-derived nickname, as the original trigger did.
  const [someone] = await d.admin('select id, nickname from profiles order by id limit 1')
  await d.admin(`update auth.users set email = 'kim.private@synthetic.invalid', raw_user_meta_data = '{}' where id = $1`, [someone.id])
  await d.admin(`update profiles set nickname = 'kim.private' where id = $1`, [someone.id])
  const before = await catalog(d), [p, m] = [await rows(d, people), await rows(d, meals)]

  for (const name of order) await d.migrate(await read('proposals/' + name))
  assert.deepEqual([await rows(d, people), await rows(d, meals)], [p, m], 'requests and meetings are unchanged')
  assert.deepEqual(await d.admin(`select id from meetings m where confirmed_count <> (select count(*) from meeting_participants where meeting_id = m.id and status = 'CONFIRMED')`), [])
  assert.deepEqual(await d.admin(`select nickname from profiles where id = $1`, [someone.id]), [{ nickname: '이음러' }])
  assert.equal((await d.admin('select 1 from notices')).length, 0, 'the upgrade sends no news')

  // Use everything once, so the rollback also has data to deal with.
  const host = await d.person(), id = await d.meeting(host), user = await d.guest(id, host)
  await d.say(user, id)
  await d.as(user, 'insert into bookmarks (user_id, meeting_id) values ($1, $2)', [user, id])
  await d.as(user, 'select block_person($1)', [host])
  await d.as(user, `select report_problem($1, 'unsafe')`, [id])
  await d.as(host, 'select cancel_meeting($1, $2)', [id, '취소해요'])
  await d.as(host, "select agree_to_terms('2026-12-23')")
  for (const who of [host, null]) await d.as(who, "select send_inquiry('other', '질문이에요')")
  const kept = [await rows(d, people), await rows(d, meals), await rows(d, 'select * from messages')]

  // Out of order it refuses as a whole.
  const full = await catalog(d)
  await assert.rejects(read('rollback/01_integrity.sql').then(d.migrate))
  assert.deepEqual(await catalog(d), full)

  for (const name of back) await d.migrate(await read('rollback/' + name))
  const now = await catalog(d)
  if (open) {
    // Older projects gave visitors rights the team never asked for. Those do not come back.
    assert.deepEqual(Object.keys(now.rights).filter(k => !(k in before.rights)), [])
    now.rights = before.rights
  }
  assert.deepEqual(now, before)
  assert.deepEqual([await rows(d, people), await rows(d, meals), await rows(d, 'select * from messages')], kept)
  assert.equal((await d.row(id)).status, 'CLOSED')
  // And forward again.
  for (const name of order) await d.migrate(await read('proposals/' + name))
}))

test('the team’s sample data also loads after the proposals', () => using({}, async d => {
  await d.migrate(await seed())
  assert.ok((await d.admin('select 1 from meetings where confirmed_count > 0')).length)
}))

test('an overfilled meeting stops the upgrade before anything changes', () => using({ proposals: [] }, async d => {
  const host = await d.person(), id = await d.meeting(host, { seats: 3 })
  await d.guest(id, host); await d.guest(id, host)
  await d.admin('alter table meetings disable trigger user'); await d.admin('update meetings set max_participants = 2 where id = $1', [id]); await d.admin('alter table meetings enable trigger user')
  const before = await catalog(d)
  await assert.rejects(read('proposals/01_integrity.sql').then(d.migrate), { code: 'P0001' })
  assert.deepEqual(await catalog(d), before)
}))
