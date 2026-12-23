// The review app on Supabase instead of the demo data. Built by live.config.mjs for the test project and by release.config.mjs for the real site.
// index.html starts main.tsx directly, so the demo never loads this file.
import { createClient } from '@supabase/supabase-js'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories'
import { createKakaoMaps } from './kakao'
import { connect } from './review'
import { createServerStore } from './server'
import { createSupabaseExtras } from './supabase'

declare const IEUM_TEST_URL: string, IEUM_TEST_PUBLIC_KEY: string, IEUM_KAKAO_KEY: string, IEUM_RELEASE: boolean

const client = createClient(IEUM_TEST_URL, IEUM_TEST_PUBLIC_KEY, { auth: { detectSessionInUrl: false } })
// The test build runs only on a project with the test mark, so wrong settings never touch another one.
// The release build needs a database with all seven proposals. Only then does this question about one's own inquiries have an answer.
const { data, error } = IEUM_RELEASE ? await client.rpc('get_inquiries', { p_ids: [] }) : await client.rpc('is_ieum_test_project')
if (IEUM_RELEASE ? !error : data === true) {
  connect(createServerStore(createSupabaseRepositories(client), createSupabaseExtras(client)), IEUM_KAKAO_KEY ? createKakaoMaps(IEUM_KAKAO_KEY) : undefined)
  await import('./main')
} else {
  if (IEUM_RELEASE) console.error('[IEUM] The database does not answer, or database/proposals/01 to 07 are not applied:', error?.message)
  document.getElementById('root')!.textContent = IEUM_RELEASE ? '이음에 연결하지 못했어요. 인터넷 연결을 확인하고 새로고침해 주세요.' : '시험용 프로젝트에 연결하지 못했어요. 인터넷 연결과 설정을 확인하고 새로고침해 주세요.'
}
