import { createMenuIngress } from './ingress.ts'

function serverKey(dictionary: string, legacy: string): string {
  try {
    const value = JSON.parse(Deno.env.get(dictionary) ?? '{}').default
    if (typeof value === 'string' && value.length) return value
  } catch { /* use legacy injected variable when available */ }
  return Deno.env.get(legacy) ?? ''
}

// Read only injected server environment, never Vite/client configuration.
Deno.serve(createMenuIngress({
  url: Deno.env.get('SUPABASE_URL') ?? '',
  anonKey: serverKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  serviceKey: serverKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
}, fetch))
