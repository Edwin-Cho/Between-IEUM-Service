// A small stand-in for the Supabase web API in front of the local database, used as the client's `fetch`.
// It speaks only the part of the protocol that the adapters use. Login here is pretend: it says nothing about real Supabase login.
const part = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const reply = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const name = text => { if (!/^[a-z_]+$/.test(text)) throw Error('Unexpected name: ' + text); return text }
const operators = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', ilike: 'ilike' }

export function api({ admin, as }) {
  /** Every request, for tests that count them. `down` makes the network fail. */
  const state = { calls: [], down: false, code: '123456', mails: [], waiting: new Set() }
  /** `at` is when the password was typed, which a renewed login keeps. */
  const session = async (user, at = Math.floor(Date.now() / 1000)) => {
    const [{ id, email }] = await admin('select id, email from auth.users where id = $1', [user])
    const exp = Math.floor(Date.now() / 1000) + 3600
    return { access_token: [part({ alg: 'none' }), part({ sub: id, exp, role: 'authenticated', amr: [{ method: 'password', timestamp: at }] }), 'local'].join('.'), token_type: 'bearer', expires_in: 3600, expires_at: exp,
      refresh_token: id, user: { id, email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' } }
  }
  const matches = async (id, password) => (await admin('select encrypted_password = extensions.crypt($2, encrypted_password) as ok from auth.users where id = $1', [id, password]))[0].ok
  const refuse = (status, error_code, msg) => reply(status, { code: status, error_code, msg })

  async function login(path, url, method, body, user) {
    const find = async email => (await admin('select id from auth.users where email = $1', [email]))[0]?.id
    if (path === 'token' && url.searchParams.get('grant_type') === 'refresh_token') return reply(200, await session(body.refresh_token, 0))
    if (path === 'token') {
      const id = await find(body.email)
      if (state.waiting.has(id)) return refuse(400, 'email_not_confirmed', 'Email not confirmed')
      return id && await matches(id, body.password) ? reply(200, await session(id)) : refuse(400, 'invalid_credentials', 'Invalid login credentials')
    }
    if (path === 'signup') {
      const [{ id }] = await admin(`insert into auth.users (id, email, encrypted_password, raw_user_meta_data) values (gen_random_uuid(), $1, extensions.crypt($2, extensions.gen_salt('bf', 4)), $3) returning id`,
        [body.email, body.password, body.data])
      state.waiting.add(id) // Until the code from the mail is used
      return reply(200, (await session(id)).user)
    }
    if (path === 'recover' || path === 'resend') { state.mails.push([path, body.email]); return reply(200, {}) }
    if (path === 'verify') {
      const id = await find(body.email)
      if (!id || !state.code || body.token !== state.code) return refuse(403, 'otp_expired', 'Token has expired or is invalid')
      state.code = '' // A code works once.
      state.waiting.delete(id)
      return reply(200, await session(id))
    }
    if (!user) return refuse(403, 'bad_jwt', 'invalid JWT')
    if (path === 'logout') return reply(204)
    if (path === 'user' && method === 'PUT') {
      if (await matches(user, body.password)) return refuse(422, 'same_password', 'New password should be different')
      if (body.password.length < 6) return refuse(422, 'weak_password', 'Password should be at least 6 characters')
      await admin(`update auth.users set encrypted_password = extensions.crypt($2, extensions.gen_salt('bf', 4)) where id = $1`, [user, body.password])
    }
    return path === 'user' ? reply(200, (await session(user)).user) : reply(404, {})
  }

  async function rest(path, url, method, body, user, headers) {
    const values = [], put = value => '$' + values.push(value)
    if (path.startsWith('rpc/')) {
      const args = Object.entries(body ?? {}).map(([key, value]) => name(key) + ' => ' + put(value))
      const [found] = await admin('select proretset from pg_proc where proname = $1', [name(path.slice(4))])
      if (!found) return reply(404, { code: 'PGRST202', message: 'Could not find the function' })
      const rows = await as(user, `select ${found.proretset ? 'coalesce(json_agg(r), \'[]\')' : 'to_json(r)'} as value from ${path.slice(4)}(${args}) r`, values)
      return reply(200, rows[0].value === '' ? null : rows[0].value)
    }
    let order = '', columns = '*', filters = []
    for (const [key, value] of url.searchParams) {
      if (key === 'select') columns = value === '*' ? '*' : value.split(',').map(name).join()
      else if (key === 'order') order = ' order by ' + value.split(',').map(item => name(item.split('.')[0]) + (item.includes('.desc') ? ' desc' : '')).join()
      else if (key !== 'columns') {
        const [, operator, rest] = value.match(/^(\w+)\.(.*)$/s)
        const list = operator === 'in' && rest.slice(1, -1).split(',').map(item => item.replace(/^"|"$/g, ''))
        filters.push(value === 'is.null' ? name(key) + ' is null' : list ? `${name(key)} in (${list.map(put)})` : `${name(key)} ${operators[operator]} ${put(rest)}`)
      }
    }
    const table = name(path), where = filters.length ? ' where ' + filters.join(' and ') : ''
    const row = body && Object.keys(body).map(name).join(), from = () => `select ${row} from json_populate_record(null::${table}, ${put(JSON.stringify(body))})`
    const back = headers.get('prefer')?.includes('return=representation'), returning = back ? ` returning ${columns}` : ''
    const sql = { GET: () => `select ${columns} from ${table}${where}${order}`, DELETE: () => `delete from ${table}${where}${returning}`,
      POST: () => `insert into ${table} (${row}) ${from()}${returning}`, PATCH: () => `update ${table} set (${row}) = (${from()})${where}${returning}` }[method]()
    if (method !== 'GET' && !back) { await as(user, sql, values); return reply(204) }
    const [{ rows }] = await as(user, `with r as (${sql}) select coalesce(json_agg(r), '[]') as rows from r`, values)
    if (!headers.get('accept')?.includes('pgrst.object')) return reply(200, rows)
    return rows.length === 1 ? reply(200, rows[0]) : reply(406, { code: 'PGRST116', message: 'Not a single row', details: `The result contains ${rows.length} rows` })
  }

  state.fetch = async (input, init = {}) => {
    const url = new URL(input), method = init.method ?? 'GET', headers = new Headers(init.headers), body = init.body ? JSON.parse(init.body) : undefined
    const [, area, , path] = url.pathname.match(/^\/(\w+)\/(v1)\/(.+)$/)
    state.calls.push(method + ' ' + path)
    if (state.down) throw TypeError('fetch failed')
    // The public key is not a person's token.
    const claims = headers.get('authorization')?.split('.')[1]
    const who = claims ? JSON.parse(Buffer.from(claims, 'base64url')) : {}, user = who.sub ?? null
    try { return await (area === 'auth' ? login(path, url, method, body, user) : rest(path, url, method, body, user && who, headers)) } catch (e) {
      if (!e.code) throw e
      return reply({ 42501: user ? 403 : 401, 23505: 409, 23503: 409 }[e.code] ?? 400, { code: e.code, message: e.message, details: e.detail ?? null, hint: null })
    }
  }
  return state
}
