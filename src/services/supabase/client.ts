import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/**
 * Supabase 클라이언트 — URL 또는 anon 키가 없으면 null.
 * VITE_DATA_SOURCE=supabase 인데 null 이면 src/services/index.ts 가 Mock 으로 바꾸지 않고 멈춥니다(fail-closed).
 * 프론트엔드에는 anon(public) 키만 사용하고, service_role 키는 절대 넣지 않습니다.
 */
export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey, { auth: { detectSessionInUrl: false } }) : null
