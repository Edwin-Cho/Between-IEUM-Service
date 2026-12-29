/**
 * Public browser configuration only. The database, not this client-side
 * check, authorizes requests. Never log or interpolate configured keys.
 */
export interface PublicBuildEnv {
  VITE_DATA_SOURCE?: string
  VITE_SUPABASE_URL?: string
  VITE_SUPABASE_ANON_KEY?: string
  VITE_KAKAO_MAP_KEY?: string
  IEUM_DEPLOY_TARGET?: string
}

const clean = (value: string | undefined) => value?.trim() ?? ''

export const configuredSource = (value: string | undefined): 'mock' | 'supabase' | null => {
  const source = clean(value).toLowerCase()
  return !source || source === 'mock' ? 'mock' : source === 'supabase' ? 'supabase' : null
}

/** Accept Supabase's publishable key or legacy anon JWT, never secret/service-role keys. */
export function isPublicSupabaseKey(value: string | undefined): boolean {
  const key = clean(value)
  if (/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)) return true
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)) return false
  try {
    const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    // JWT signatures are checked by Supabase; we only reject the wrong key type.
    return payload !== null && typeof payload === 'object' && payload.role === 'anon'
  } catch {
    return false
  }
}

export function getPublicSupabaseConfig(
  env: PublicBuildEnv,
  production = false,
): { url: string; key: string } | null {
  const url = clean(env.VITE_SUPABASE_URL)
  const key = clean(env.VITE_SUPABASE_ANON_KEY)
  if (!url || !isPublicSupabaseKey(key)) return null
  try {
    const parsed = new URL(url)
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
    if (
      parsed.username || parsed.password || parsed.search || parsed.hash ||
      (parsed.pathname !== '/' && parsed.pathname !== '') ||
      (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback && !production)) ||
      (production && loopback)
    ) return null
    return { url, key }
  } catch {
    return null
  }
}

export function assertBuildConfig(env: PublicBuildEnv): void {
  const target = clean(env.IEUM_DEPLOY_TARGET)
  const source = configuredSource(env.VITE_DATA_SOURCE)
  if (target && target !== 'production' && target !== 'preview') {
    throw new Error('Unknown IEUM_DEPLOY_TARGET.')
  }
  if (!source) throw new Error('VITE_DATA_SOURCE must be mock or supabase.')
  if (target === 'production') {
    if (clean(env.VITE_DATA_SOURCE) !== 'supabase' || !getPublicSupabaseConfig(env, true)) {
      throw new Error('Production requires VITE_DATA_SOURCE=supabase, an HTTPS Supabase URL, and a publishable/anon key.')
    }
  }
  if (target === 'preview') {
    if (
      clean(env.VITE_DATA_SOURCE) !== 'mock' ||
      clean(env.VITE_SUPABASE_URL) || clean(env.VITE_SUPABASE_ANON_KEY) || clean(env.VITE_KAKAO_MAP_KEY)
    ) {
      throw new Error('PR preview requires explicit mock data and no Supabase or Kakao configuration.')
    }
  }
  if (clean(env.VITE_SUPABASE_ANON_KEY) && !isPublicSupabaseKey(env.VITE_SUPABASE_ANON_KEY)) {
    throw new Error('Only a Supabase publishable/anon key may be included in browser configuration.')
  }
  if (source === 'supabase' && !getPublicSupabaseConfig(env)) {
    throw new Error('Invalid or missing Supabase browser URL/public key.')
  }
}
