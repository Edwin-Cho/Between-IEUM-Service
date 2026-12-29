/**
 * 데이터 소스 스위치 — 페이지·컴포넌트는 여기의 `repositories` 만 사용합니다.
 *
 *   VITE_DATA_SOURCE=supabase + URL·anon 키 있음 → Supabase
 *   VITE_DATA_SOURCE=supabase + 키 누락          → 멈춤(fail-closed): 모든 요청이 설정 오류를 돌려줍니다.
 *                                                   실데이터를 기대한 배포가 몰래 Mock 으로 바뀌지 않게 합니다.
 *   명시적 mock 또는 미설정(로컬 기본값)          → localStorage Mock
 *   알 수 없는 모드·잘못된 키                    → fail-closed
 */
import { createMockRepositories } from '../mocks/mockRepositories'
import type { DataSourceMode } from '../types/domain'
import { configuredSource } from './config'
import { supabase } from './supabase/client'
import { createSupabaseRepositories } from './supabase/supabaseRepositories'
import type { Repositories } from './types'

const requested = configuredSource(import.meta.env.VITE_DATA_SOURCE)

const MISSING_ENV =
  'Supabase 설정(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)이 없어 데이터를 불러올 수 없어요. 관리자에게 알려 주세요.'

/** 키가 빠진 Supabase 모드: 모든 비동기 요청은 설정 오류로 끝나고, 구독은 아무것도 하지 않습니다. */
function createUnavailableRepositories(): Repositories {
  const fail = () => Promise.reject(new Error(MISSING_ENV))
  const noop = () => () => {}
  const quiet = () => Promise.resolve()
  const repo = <T extends object>(subscriptions: string[] = [], silent: string[] = []) =>
    new Proxy({} as T, {
      get: (_, key) => (subscriptions.includes(String(key)) ? noop : silent.includes(String(key)) ? quiet : fail),
    })
  return {
    mode: 'supabase',
    auth: repo(['onAuthChange']),
    meetings: repo(),
    chat: repo(['subscribe']),
    analytics: repo([], ['track']), // 이벤트 기록 실패로 화면이 깨지지 않게 조용히 버립니다
    support: repo(),
    partners: repo(),
  }
}

if (requested !== 'mock' && !supabase) {
  console.error(`[IEUM] 데이터 소스 설정 오류: ${MISSING_ENV}`)
}

export const dataSourceMode: DataSourceMode = requested === 'mock' ? 'mock' : 'supabase'

export const repositories: Repositories =
  dataSourceMode === 'mock'
    ? createMockRepositories()
    : supabase
      ? createSupabaseRepositories(supabase)
      : createUnavailableRepositories()

export type * from './types'
