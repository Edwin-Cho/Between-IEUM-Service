import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MENU_CATEGORIES, type MeetingFilter, type MeetingStatus } from '../../types/domain'
import { validCivilDate } from './calendarModel'
import type { FilterKey } from './FilterBar'

type ParamKey = 'q' | 'menu' | 'region' | 'date' | 'status'
const STATUSES: MeetingStatus[] = ['OPEN', 'FULL']
const DEBOUNCE_MS = 300

/**
 * 홈 필터 상태 — URL 쿼리(q, menu, region, date, status)에 두어 새로고침·뒤로 가기에서 복원.
 * 키워드는 입력값(keyword)을 300ms 뒤 URL 에 반영합니다.
 */
export function useFeedFilters() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q')?.trim() ?? ''
  const menu = MENU_CATEGORIES.find((item) => item === params.get('menu')) ?? ''
  const region = params.get('region')?.trim() ?? ''
  const rawDate = params.get('date') ?? ''
  const date = validCivilDate(rawDate) ? rawDate : ''
  // Closed and expired meetings stay in history, not the public discovery feed.
  const status = STATUSES.find((item) => item === params.get('status')) ?? 'OPEN'

  // URL 의 q 가 바깥(뒤로 가기·초기화)에서 바뀌면 입력값도 맞춤
  const [keyword, setKeyword] = useState(q)
  const [syncedQ, setSyncedQ] = useState(q)
  if (q !== syncedQ) {
    setSyncedQ(q)
    if (keyword.trim() !== q) setKeyword(q)
  }

  const setParam = useCallback(
    (key: ParamKey, value: string, replace = false) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          if (value) next.set(key, value)
          else next.delete(key)
          return next
        },
        { replace },
      )
    },
    [setParams],
  )

  useEffect(() => {
    const trimmed = keyword.trim()
    if (trimmed === q) return
    const timer = window.setTimeout(() => setParam('q', trimmed, true), DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [keyword, q, setParam])

  const filter = useMemo<MeetingFilter>(() => {
    const f: MeetingFilter = {}
    if (q) f.query = q
    if (menu) f.menuCategory = menu
    if (region) f.location = region
    if (date) f.date = date
    if (status) f.status = status
    return f
  }, [q, menu, region, date, status])

  const setValue = useCallback((key: FilterKey, value: string) => setParam(key, value), [setParam])

  const reset = useCallback(() => {
    setKeyword('')
    setParams(new URLSearchParams())
  }, [setParams])

  const values: Record<FilterKey, string> = { menu, region, date, status }

  return {
    keyword,
    setKeyword,
    values,
    setValue,
    filter,
    reset,
  }
}
