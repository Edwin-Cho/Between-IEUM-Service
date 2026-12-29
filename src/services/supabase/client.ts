import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { configuredSource, getPublicSupabaseConfig } from '../config'

/**
 * Mock mode does not instantiate a Supabase client at all.
 * Invalid live configuration fails closed; only a public anon/publishable key is accepted.
 */
const config = configuredSource(import.meta.env.VITE_DATA_SOURCE) === 'supabase'
  ? getPublicSupabaseConfig({
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
    })
  : null

export const supabase: SupabaseClient | null =
  config ? createClient(config.url, config.key, { auth: { detectSessionInUrl: false } }) : null
