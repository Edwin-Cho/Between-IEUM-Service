import { isStaticWebp } from '../_shared/staticWebp.ts'

const MAX = 512 * 1024
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const v4name = /^menu-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$/
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type, x-meeting-id, x-photo-name, x-photo-action',
  'Cache-Control': 'no-store' }
const reply = (status: number, body: Record<string, string>) => Response.json(body, { status, headers: cors })

export function createMenuIngress(env: { url: string; anonKey: string; serviceKey: string }, request: typeof fetch) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (req.method !== 'POST') return reply(405, { error: 'POST only' })
    const token = req.headers.get('authorization') ?? ''
    if (!/^Bearer [^ ]+$/i.test(token)) return reply(401, { error: 'Sign in required' })
    const meeting = req.headers.get('x-meeting-id') ?? ''
    const name = req.headers.get('x-photo-name') ?? ''
    if (meeting.length !== 36 || !id.test(meeting) || name.length !== 46 || !v4name.test(name)) return reply(400, { error: 'Invalid scope' })
    const removing = req.headers.get('x-photo-action') === 'remove'
    if (!removing && (req.headers.get('content-type') !== 'image/webp' || !req.body)) return reply(415, { error: 'Static WebP required' })
    if (Number(req.headers.get('content-length')) > MAX) return reply(413, { error: 'File too large' })
    if (!env.url || !env.anonKey || !env.serviceKey) return reply(503, { error: 'Upload service not configured' })
    const headers = { apikey: env.anonKey, Authorization: token }
    try {
      const auth = await request(env.url + '/auth/v1/user', { headers, redirect: 'error' })
      if (!auth.ok) return reply(401, { error: 'Sign in required' })
      const who: unknown = (await auth.json()).id
      if (typeof who !== 'string' || who.length !== 36 || !id.test(who)) return reply(401, { error: 'Invalid user' })
      const path = who + '/' + meeting + '/' + name
      const admin = { apikey:env.serviceKey,
        ...(env.serviceKey.startsWith('sb_secret_') ? {} : { Authorization:'Bearer ' + env.serviceKey }) }
      if (removing) {
        // Direct Storage DELETE is denied. Once retired, the FK guarantees
        // this immutable path cannot become active again, even between APIs.
        const retire = await request(env.url + '/rest/v1/rpc/ieum_retire_menu_photo', { method:'POST',
          headers:{...headers,'Content-Type':'application/json'}, redirect:'error',
          body:JSON.stringify({p_meeting_id:meeting,p_name:name}) })
        if (!retire.ok) return reply(503,{error:'Retirement unavailable'})
        if (await retire.json() !== 'retired') return reply(409,{error:'Photo linked or not owned'})
        const removed = await request(env.url + '/storage/v1/object/meeting-menu-photos', {method:'DELETE',
          headers:{...admin,'Content-Type':'application/json'},body:JSON.stringify({prefixes:[path]}),redirect:'error'})
        if (!removed.ok) return reply(502,{error:'Unlinked object cleanup not confirmed'})
        const info = await request(env.url+'/storage/v1/object/info/meeting-menu-photos/'+path,{headers:admin,redirect:'error'})
        if (info.ok) return reply(502,{error:'Unlinked object still exists'})
        const detail = await info.json().catch(()=>({}))
        if (!([400,404].includes(info.status) && (detail.code === 'NoSuchKey' || detail.error === 'NoSuchKey' ||
            (info.status === 404 && !detail.code && !detail.error)))) {
          return reply(502,{error:'Unlinked object cleanup not confirmed'})
        }
        return Response.json({removed:true},{headers:cors})
      }
      if (!req.body) return reply(415,{error:'Static WebP required'})
      const reader = req.body.getReader()
      const bytes = new Uint8Array(MAX)
      let length = 0
      try {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          if (length + value.length > MAX) { await reader.cancel(); return reply(413, { error: 'File too large' }) }
          bytes.set(value, length); length += value.length
        }
      } finally { reader.releaseLock() }
      const photo = bytes.subarray(0, length)
      if (!isStaticWebp(photo, 512, 384)) return reply(422, { error: 'Invalid raster header, dimensions or metadata' })
      const quota = await request(env.url + '/rest/v1/rpc/ieum_reserve_menu_upload', { method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_meeting_id: meeting }), redirect:'error' })
      if (!quota.ok) return reply(503, { error: 'Upload validator unavailable' })
      if (await quota.json() !== true) return reply(403, { error: 'Upload not allowed for this user, meeting or quota' })
      const stored = await request(env.url + '/storage/v1/object/meeting-menu-photos/' + path, { method:'POST',
        headers: { ...admin, 'Content-Type':'image/webp', 'Cache-Control':'max-age=60', 'x-upsert':'false' },
        body: photo, redirect:'error' })
      if (!stored.ok) {
        const code = await stored.json().catch(() => ({}))
        if (stored.status === 409 || code.error === 'Duplicate' || code.code === 'ResourceAlreadyExists' ||
            code.code === 'KeyAlreadyExists') return reply(409, { error:'Immutable file conflict' })
        return reply(502, { error:'Storage unavailable' })
      }
      const registration = await request(env.url + '/rest/v1/rpc/ieum_register_menu_photo',{method:'POST',
        headers:{...admin,'Content-Type':'application/json'},redirect:'error',
        body:JSON.stringify({p_host:who,p_meeting_id:meeting,p_name:name})})
      if (!registration.ok || await registration.json() !== true) return reply(503,{error:'Object uploaded; registration unconfirmed'})
      return reply(201, { path })
    } catch { return reply(503, { error:'Upload service unavailable' }) }
  }
}
