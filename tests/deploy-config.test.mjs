import assert from 'node:assert/strict'
import test from 'node:test'
import { assertBuildConfig, configuredSource, getPublicSupabaseConfig, isPublicSupabaseKey } from '../src/services/config.ts'

const fakeJwt = (role) =>
  [JSON.stringify({ alg: 'HS256' }), JSON.stringify({ role }), 'test-fixture-signature']
    .map((part) => Buffer.from(part).toString('base64url')).join('.')

const anon = fakeJwt('anon')
const publishable = 'sb_publishable_' + 'x'.repeat(24)
const live = {
  IEUM_DEPLOY_TARGET: 'production',
  VITE_DATA_SOURCE: 'supabase',
  VITE_SUPABASE_URL: 'https://example.test/',
  VITE_SUPABASE_ANON_KEY: anon,
}

test('production cannot fall back to mock or build without valid public DB config', () => {
  assert.doesNotThrow(() => assertBuildConfig(live))
  assert.doesNotThrow(() => assertBuildConfig({ ...live, VITE_SUPABASE_ANON_KEY: publishable }))
  for (const changed of [
    { VITE_DATA_SOURCE: undefined },
    { VITE_DATA_SOURCE: 'mock' },
    { VITE_DATA_SOURCE: 'suapbase' },
    { VITE_SUPABASE_URL: undefined },
    { VITE_SUPABASE_ANON_KEY: '' },
    { VITE_SUPABASE_ANON_KEY: fakeJwt('service_role') },
    { VITE_SUPABASE_ANON_KEY: 'sb_secret_' + 'x'.repeat(24) },
    { VITE_SUPABASE_URL: 'http://example.test' },
    { VITE_SUPABASE_URL: 'https://localhost' },
    { VITE_SUPABASE_URL: 'https://name:pass@example.test' },
  ]) assert.throws(() => assertBuildConfig({ ...live, ...changed }))
})

test('preview is an explicit mock build with no production browser environment', () => {
  const preview = { IEUM_DEPLOY_TARGET: 'preview', VITE_DATA_SOURCE: 'mock' }
  assert.doesNotThrow(() => assertBuildConfig(preview))
  for (const changed of [
    { VITE_DATA_SOURCE: undefined },
    { VITE_DATA_SOURCE: 'supabase' },
    { VITE_SUPABASE_URL: live.VITE_SUPABASE_URL },
    { VITE_SUPABASE_ANON_KEY: anon },
    { VITE_KAKAO_MAP_KEY: 'example-not-a-real-key' },
  ]) assert.throws(() => assertBuildConfig({ ...preview, ...changed }))
})

test('local mock remains default; malformed source/secret key fail closed', () => {
  assert.equal(configuredSource(undefined), 'mock')
  assert.equal(configuredSource('Supabase'), 'supabase')
  assert.equal(configuredSource('typo'), null)
  assert.doesNotThrow(() => assertBuildConfig({}))
  assert.doesNotThrow(() => assertBuildConfig({ VITE_DATA_SOURCE: 'mock' }))
  assert.throws(() => assertBuildConfig({ VITE_DATA_SOURCE: 'typo' }))
  assert.throws(() => assertBuildConfig({ VITE_DATA_SOURCE: 'mock', VITE_SUPABASE_ANON_KEY: fakeJwt('service_role') }))
  assert.throws(() => assertBuildConfig({ IEUM_DEPLOY_TARGET: 'typo', VITE_DATA_SOURCE: 'mock' }))
  assert.equal(isPublicSupabaseKey(anon), true)
  assert.equal(isPublicSupabaseKey('a.b.c'), false)
  assert.equal(isPublicSupabaseKey(publishable), true)
  assert.equal(isPublicSupabaseKey(fakeJwt('service_role')), false)
  const local = { VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_ANON_KEY: anon }
  assert.ok(getPublicSupabaseConfig(local))
  assert.equal(getPublicSupabaseConfig(local, true), null)
  for (const url of ['https://example.test/auth/v1', 'https://example.test?q=abc', 'https://example.test/#abc', 'javascript:alert(1)']) {
    assert.equal(getPublicSupabaseConfig({ ...local, VITE_SUPABASE_URL: url }), null)
  }
})
