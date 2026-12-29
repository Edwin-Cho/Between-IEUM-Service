/**
 * 피드 → 상세 → "← 모임 둘러보기" 로 돌아올 때 같은 필터·같은 스크롤 위치로 복귀.
 * 필터는 URL 쿼리(useFeedFilters)에 있으므로 떠날 때의 쿼리 문자열과 scrollY 만 sessionStorage 에 둡니다.
 * (ieum.draft.* 는 작성 초안 전용 — 피드 상태는 ieum.feed.* 키를 씁니다)
 */
const FEED_RETURN_KEY = 'ieum.feed.return'

export interface FeedReturn {
  /** 떠날 때의 location.search ('' 또는 '?menu=...') */
  search: string
  scrollY: number
  filtersExpanded?: boolean
}

/** 라우터 state — 이 값이 있거나 브라우저 뒤로 가기(POP)일 때만 스크롤을 복원 */
export const FEED_RESTORE_STATE = { restoreFeed: true } as const

export function saveFeedReturn(search: string, filtersExpanded = false): void {
  try {
    const value: FeedReturn = { search, scrollY: Math.round(window.scrollY), filtersExpanded }
    sessionStorage.setItem(FEED_RETURN_KEY, JSON.stringify(value))
  } catch {
    // 저장소를 쓸 수 없으면 복원 없이 동작
  }
}

export function readFeedReturn(): FeedReturn | null {
  try {
    const raw = sessionStorage.getItem(FEED_RETURN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<FeedReturn>
    if (typeof parsed.search !== 'string' || typeof parsed.scrollY !== 'number') return null
    // 다른 사이트로 가는 주소가 되지 않게 쿼리 문자열만 허용
    if (parsed.search !== '' && !parsed.search.startsWith('?')) return null
    return { search: parsed.search, scrollY: Math.max(0, parsed.scrollY), filtersExpanded: parsed.filtersExpanded === true }
  } catch {
    return null
  }
}

export function clearFeedReturn(): void {
  try {
    sessionStorage.removeItem(FEED_RETURN_KEY)
  } catch {
    // 무시
  }
}
