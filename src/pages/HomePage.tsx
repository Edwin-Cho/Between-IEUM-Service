import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, ButtonLink, EmptyState } from '../components/ui'
import { LocateFixed } from 'lucide-react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { FilterBar, KEYWORD_INPUT_ID } from '../features/discovery/FilterBar'
import { FEED_TITLE_ID, HomeHero } from '../features/discovery/HomeHero'
import { MeetingCard, MeetingCardSkeleton } from '../features/discovery/MeetingCard'
import { MenuChips } from '../features/discovery/MenuChips'
import { FEED_RESTORE_STATE, clearFeedReturn, readFeedReturn, saveFeedReturn } from '../features/discovery/feedReturn'
import { regionOf } from '../features/discovery/format'
import { localDayKey } from '../features/discovery/calendarModel'
import { feedStatus } from '../features/discovery/feedStatus'
import { StatusChips } from '../features/discovery/StatusChips'
import { sortMeetings } from '../features/discovery/sort'
import { useMeetingClock } from '../features/discovery/useMeetingClock'
import { useCurrentUser } from '../features/discovery/useCurrentUser'
import { useFeedFilters } from '../features/discovery/useFeedFilters'
import { useHomeRegion } from '../features/discovery/useHomeRegion'
import { useCallback } from 'react'
import styles from '../features/discovery/HomeFeed.module.css'
import { repositories } from '../services'
import type { Meeting } from '../types/domain'

const CREATE_PATH = '/meetings/new'

interface FeedResult {
  /** 이 결과를 만든 요청 키 — 현재 요청 키와 다르면 새로 불러오는 중 */
  request: string | null
  meetings: Meeting[] | null
  error: string | null
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : '모임을 불러오지 못했어요.'
}

export default function HomePage() {
  const { user } = useCurrentUser()
  const { keyword, setKeyword, values, setValue, filter, reset } = useFeedFilters()
  const changeRegion = useCallback((name: string) => setValue('region', name), [setValue])
  const localRegion = useHomeRegion(values.region, changeRegion)
  const effectiveValues = { ...values, region: localRegion.region }
  const setFilterValue: typeof setValue = (key, value) => {
    if (key === 'region') localRegion.selectRegion(value)
    else setValue(key, value)
  }
  const resetFilters = () => { localRegion.resetAutomatic(); reset() }
  const [reloadToken, setReloadToken] = useState(0)
  const [result, setResult] = useState<FeedResult>({ request: null, meetings: null, error: null })
  // 전체 모임: 기존 지역명 선택지 및 만료 시각 검증에만 사용. 종료된 항목은 공개 UI에 노출하지 않음.
  const [allMeetings, setAllMeetings] = useState<Meeting[] | null>(null)
  // 호스트 닉네임 (hostId → 닉네임, 못 불러오면 null)
  const [hostNames, setHostNames] = useState<Record<string, string | null>>({})
  const location = useLocation()
  const navigationType = useNavigationType()

  const filterKey = JSON.stringify(filter)
  const { query, menuCategory, date } = filter
  const region = localRegion.region
  const requestKey = JSON.stringify([query, menuCategory, region, date, reloadToken])
  const loading = result.request !== requestKey

  const userIdRef = useRef<string | null>(null)
  useEffect(() => {
    userIdRef.current = user?.id ?? null
  }, [user])

  // 서버의 OPEN 값이 시작 시각 이후에도 남을 수 있어 모집 상태는 화면에서 판정합니다.
  const narrowed = Boolean(query || menuCategory || region || date)
  useEffect(() => {
    let active = true
    const criteria = narrowed ? { discoverableOnly: true, query, menuCategory, location: region, date } : { discoverableOnly: true }
    repositories.meetings.list(criteria).then(
      (meetings) => {
        if (!active) return
        if (!narrowed) setAllMeetings(meetings)
        setResult({ request: requestKey, meetings, error: null })
      },
      (e: unknown) =>
        active && setResult((prev) => ({ request: requestKey, meetings: prev.meetings, error: errorMessage(e) })),
    )
    return () => {
      active = false
    }
  }, [query, menuCategory, region, date, narrowed, requestKey])

  // 필터가 있는 링크로 처음 진입한 경우에만 전체 목록을 따로 가져옵니다.
  useEffect(() => {
    if (!narrowed || allMeetings) return
    let active = true
    repositories.meetings.list({ discoverableOnly: true }).then(
      (list) => {
        if (active) setAllMeetings(list)
      },
      () => undefined,
    )
    return () => {
      active = false
    }
  }, [narrowed, allMeetings, reloadToken])

  const schedules = useMemo(() => {
    if (!allMeetings || result.meetings === allMeetings) return result.meetings ?? []
    return allMeetings.concat(result.meetings ?? [])
  }, [allMeetings, result.meetings])
  const now = useMeetingClock(schedules)
  const meetings = useMemo(() => {
    if (!result.meetings) return null
    const current = result.meetings.map((m) => {
      const status = feedStatus(m, now)
      return m.status === status ? m : { ...m, status }
    })
    return sortMeetings(current.filter((m) => m.status !== 'CLOSED' && m.status === filter.status), new Date(now))
  }, [result.meetings, filter.status, now])

  const regions = useMemo(() => {
    const unique = [...new Set((allMeetings ?? []).filter(m => feedStatus(m, now) !== 'CLOSED').map((m) => regionOf(m.location)))]
    return unique.sort((a, b) => a.localeCompare(b, 'ko'))
  }, [allMeetings, now])

  // 카드의 호스트 줄 — 아직 모르는 호스트만 한 번씩 조회 (실패하면 닉네임 없이 표시)
  const hostIdsKey = useMemo(
    () => [...new Set((meetings ?? []).map((m) => m.hostId))].sort().join(','),
    [meetings],
  )
  const knownHostsRef = useRef(new Set<string>())
  useEffect(() => {
    const missing = hostIdsKey.split(',').filter((id) => id && !knownHostsRef.current.has(id))
    if (missing.length === 0) return
    missing.forEach((id) => knownHostsRef.current.add(id))
    void repositories.auth
      .getNicknames(missing)
      .then((names) => setHostNames((prev) => ({ ...prev, ...names })))
      .catch(() => missing.forEach((id) => knownHostsRef.current.delete(id)))
  }, [hostIdsKey])

  // 상세에서 "← 모임 둘러보기"(state) 또는 브라우저 뒤로 가기(POP)로 왔으면, 목록을 받은 뒤 떠날 때의 스크롤로 복귀
  const [restore] = useState(() => {
    const saved = readFeedReturn()
    const wantsRestore =
      navigationType === 'POP' ||
      (location.state as Partial<typeof FEED_RESTORE_STATE> | null)?.restoreFeed === FEED_RESTORE_STATE.restoreFeed
    return saved && wantsRestore && saved.search === location.search ? saved : null
  })
  const restoreY = restore?.scrollY ?? null
  // Restore the disclosure geometry too; on a short feed the collapsed panel
  // would clamp scrollY and move the reader away from the card they opened.
  const [filtersExpanded, setFiltersExpanded] = useState(restore?.filtersExpanded ?? false)
  const restoredRef = useRef(false)

  // filter_applied — 첫 로드는 제외하고, 적용된 조합이 바뀔 때만 (검색 원문은 넣지 않음)
  const lastFilterKey = useRef<string | null>(null)
  useEffect(() => {
    if (lastFilterKey.current === filterKey) return
    const isFirst = lastFilterKey.current === null
    lastFilterKey.current = filterKey
    if (isFirst) return
    void repositories.analytics.track(
      'filter_applied',
      {
        menuCategory: filter.menuCategory ?? null,
        hasLocation: Boolean(filter.location),
        status: filter.status ?? null,
        date: filter.date ?? null,
        hasQuery: Boolean(filter.query),
      },
      userIdRef.current,
    )
  }, [filter, filterKey])

  // 목록이 처음 그려진 뒤 한 번만 복원 (이후에는 저장값을 지워 다른 경로로 돌아올 때 튀지 않게)
  const listReady = !loading && !result.error && result.meetings !== null
  useEffect(() => {
    if (restoreY === null) {
      clearFeedReturn()
      return
    }
    if (!listReady || restoredRef.current) return
    restoredRef.current = true
    clearFeedReturn()
    window.scrollTo(0, restoreY)
  }, [listReady, restoreY])

  const rememberFeed = () => saveFeedReturn(location.search, filtersExpanded)

  const createHref = user ? CREATE_PATH : `/profile?redirect=${encodeURIComponent(CREATE_PATH)}`
  const showError = !loading && result.error !== null
  const liveMessage = loading
    ? '조건에 맞는 모임을 불러오는 중이에요.'
    : showError || meetings === null ? '' : `조건에 맞는 모임 ${meetings.length}개를 찾았어요.`

  const resetFromEmpty = () => {
    resetFilters()
    document.getElementById(KEYWORD_INPUT_ID)?.focus()
  }

  // 적용된 필터가 없으면 초기화 버튼은 비활성 — 초기화 직후 버튼이 비활성이 되므로 포커스는 피드 제목으로
  const hasFilter = keyword.trim() !== '' || Boolean(effectiveValues.region || values.menu || values.date || values.status === 'FULL')
  const resetFromHeader = () => {
    resetFilters()
    document.getElementById(FEED_TITLE_ID)?.focus({ preventScroll: true })
  }

  return (
    <div className={styles.page}>
      <HomeHero />

      <section className={styles.feed} aria-labelledby={FEED_TITLE_ID} data-feed-loading={loading ? 'true' : undefined}>
        <div className={styles.feedHeader}>
          <div className={styles.feedIntro}>
            <h2 id={FEED_TITLE_ID} className={styles.feedTitle} tabIndex={-1}>
              모임 둘러보기
            </h2>
            <p key={`${result.request}:${values.status}`} className={`${styles.feedCount} tabularNums`}>
              {loading ? (
                !meetings?.length ? '모임을 불러오는 중…' : '새 조건을 불러오는 중 · 이전 목록 표시'
              ) : showError || meetings === null ? '모임 목록을 확인할 수 없어요.' : (
                <>{values.status === 'FULL' ? '정원 마감' : '모집 중'} {meetings.length}개</>
              )}
            </p>
          </div>
          {hasFilter && (
            <Button variant="secondary" size="sm" onClick={resetFromHeader}>
              필터 초기화
            </Button>
          )}
        </div>

        <div className={styles.filterArea}>
        <div className={styles.locationChoice}>
          <div className={styles.locationText}>
            <span className={styles.locationTitle}><LocateFixed size={16} aria-hidden="true" /> <strong>지역 기준</strong></span>
            <span role="status" className={styles.locationStatus}>{localRegion.message}</span>
          </div>
          {localRegion.available && <Button variant="secondary" size="sm"
            onClick={localRegion.busy ? localRegion.stopLocation : localRegion.useLocation}>
            {localRegion.busy ? '위치 확인 취소' : '내 위치 사용'}
          </Button>}
          {(localRegion.available || localRegion.defaultEnabled) && <label className={styles.locationPreference}>
            <input type="checkbox" checked={localRegion.defaultEnabled} onChange={e=>localRegion.chooseDefault(e.target.checked)} />
            내 위치를 기본으로 사용
          </label>}
          {localRegion.available && <p className={styles.locationNotice}>위치 좌표는 카카오에 보내 동네를 확인하고, 확인한 법정동 코드로 이음 서버에서 모임을 검색해요. 위치는 이 탭에서만 최대 5분 사용해요. 기본값은 다음 방문에 이미 허용된 권한으로만 사용해요.</p>}
        </div>
        <FilterBar
          keyword={keyword}
          values={effectiveValues}
          regionNames={regions}
          today={localDayKey(new Date(now))}
          expanded={filtersExpanded}
          onExpandedChange={setFiltersExpanded}
          onRegionSearchEdit={localRegion.pausePending}
          onKeywordChange={setKeyword}
          onChange={setFilterValue}
        />
        </div>

        <MenuChips value={values.menu} onChange={(value) => setValue('menu', value)} />
        <StatusChips value={values.status} onChange={(value) => setValue('status', value)} />

        <p className="visually-hidden" role="status" aria-live="polite">
          {liveMessage}
        </p>

        {showError ? (
          <div className={styles.error} role="alert">
            <p>{result.error}</p>
            <Button variant="secondary" onClick={() => setReloadToken((t) => t + 1)}>
              다시 시도
            </Button>
          </div>
        ) : meetings === null || (loading && meetings.length === 0) ? (
          <div aria-busy="true">
            <span className="visually-hidden">모임을 불러오는 중…</span>
            <ul className={styles.grid}>
              {[0, 1, 2].map((i) => (
                <MeetingCardSkeleton key={i} />
              ))}
            </ul>
          </div>
        ) : meetings.length === 0 && !hasFilter ? (
          <EmptyState
            title="아직 모집 중인 모임이 없어요"
            description="원하는 메뉴와 시간을 골라 첫 모임을 만들어 보세요."
            action={<ButtonLink to={createHref}>모임 만들기</ButtonLink>}
            headingLevel={3}
          />
        ) : meetings.length === 0 ? (
          <EmptyState
            title="조건에 맞는 모임이 없어요"
            description={localRegion.automaticRegion ? "지역 검색에서 인근 구·동으로 범위를 넓히거나 직접 모집글을 올려 보세요." : "필터를 바꾸거나 직접 모집글을 올려 보세요."}
            action={
              <Button variant="secondary" onClick={resetFromEmpty}>
                필터 초기화
              </Button>
            }
            secondaryAction={<ButtonLink to={createHref}>직접 모집글 올리기</ButtonLink>}
            headingLevel={3}
          />
        ) : (
          <ul className={styles.grid} aria-busy={loading || undefined} aria-hidden={loading || undefined} inert={loading || undefined}>
            {meetings.map((m, index) => (
              <MeetingCard
                key={m.id}
                meeting={m}
                hostName={hostNames[m.hostId] ?? null}
                onNavigate={rememberFeed}
                eagerArtwork={index < 3}
              />
            ))}
          </ul>
        )}
      </section>

      <div className={styles.guideLink}>
        <p>참여 방법이 궁금한가요?</p>
        <ButtonLink to="/guide" variant="secondary" size="sm">이용 안내</ButtonLink>
      </div>
    </div>
  )
}
