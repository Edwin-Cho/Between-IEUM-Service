import { useEffect, useMemo, useRef, useState } from 'react'
import { Compass, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, Chip, EmptyState, SegmentedTabs } from '../components/ui'
import { MENU_CATEGORIES, type MenuCategory } from '../types/domain'
import {
  BUDGET_OPTIONS,
  buildMeetingLinkFromRecommendation,
  filterMenuCandidates,
  MEAL_TIME_OPTIONS,
  PARTY_SIZE_OPTIONS,
  type BudgetOption,
  type MealTimeOption,
  type MenuCandidate,
  type PartySizeOption,
} from '../features/recommend/menuCatalog'
import { FoodPhotoGallery } from '../features/recommend/FoodPhotoGallery'
import { MenuCandidateArtwork } from '../features/recommend/MenuCandidateArtwork'
import { MenuReel, MenuRevealCelebration } from '../features/recommend/MenuReel'
import { MENU_REEL_DURATION_MS, planMenuDraw, type MenuReelPlan } from '../features/recommend/menuReelModel'
import styles from '../features/recommend/RecommendPage.module.css'

import { useCurrentUser } from '../features/auth/useCurrentUser'
import { NearbyRecommendations, type NearbyControls } from '../features/recommend/NearbyRecommendations'

type Mode = 'menu' | 'nearby'
const MAX_HISTORY = 5


export default function RecommendPage() {
  const [mode, setMode] = useState<Mode>('menu')
  const { user, loading } = useCurrentUser()
  const nearby = useRef<NearbyControls>(null)
  const modes = [
    { id: 'menu' as const, label: '메뉴만 추천' },
    {
      id: 'nearby' as const, label: '내 위치로 식당 찾기', disabled: loading,
      describedBy: 'nearby-location-notice', onActivate: () => nearby.current?.start(),
    },
  ]
  const [mealTime, setMealTime] = useState<MealTimeOption>('ANY')
  const [partySize, setPartySize] = useState<PartySizeOption>('2')
  const [budget, setBudget] = useState<BudgetOption>('ANY')
  const [excluded, setExcluded] = useState<MenuCategory[]>([])
  const [current, setCurrent] = useState<MenuCandidate | null>(null)
  const [revealKey, setRevealKey] = useState(0)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [history, setHistory] = useState<MenuCandidate[]>([])
  const [reel, setReel] = useState<MenuReelPlan | null>(null)
  const [freshDraw, setFreshDraw] = useState(false)
  const [announcement, setAnnouncement] = useState<{ id: number; text: string }>({ id: 0, text: '' })
  const pendingDraw = useRef<{ token: symbol; timer: number | null } | null>(null)
  const resultArea = useRef<HTMLElement>(null)

  const pool = useMemo(
    () =>
      filterMenuCandidates({
        mealTime,
        partySize,
        budget,
        excludedCategories: excluded,
      }),
    [mealTime, partySize, budget, excluded],
  )

  const clearTimers = () => {
    const timer = pendingDraw.current?.timer
    if (typeof timer === 'number') window.clearTimeout(timer)
    pendingDraw.current = null
  }

  useEffect(() => clearTimers, [])

  useEffect(() => {
    // On a small screen keep the activated draw in sight, without moving focus
    // or adding smooth-scroll motion. The desktop layout does not need this.
    if (!(reel || (freshDraw && current)) || !window.matchMedia('(max-width: 767px)').matches) return
    const element = resultArea.current
    if (element && element.getBoundingClientRect().top > window.innerHeight * 0.42) {
      element.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }, [reel, current, freshDraw])

  const clearRecommendation = () => {
    clearTimers()
    setReel(null)
    setCurrent(null)
    setFreshDraw(false)
    setAnnouncement((prev) => ({ id: prev.id, text: '' }))
  }

  const toggleExcluded = (category: MenuCategory) => {
    clearRecommendation()
    setExcluded((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]))
  }

  const applyWinner = (picked: MenuCandidate) => {
    setReel(null)
    setFreshDraw(true)
    setCurrent(picked)
    setRevealKey((n) => n + 1)
    setAnnouncement((prev) => ({ id: prev.id + 1, text: `추천 메뉴는 ${picked.dishName}이에요. ${picked.costRange}.` }))
    setHistory((prev) => [picked, ...prev.filter((item) => item.id !== picked.id)].slice(0, MAX_HISTORY))
  }

  const handleRecommend = () => {
    if (pendingDraw.current || pool.candidates.length === 0) return
    const draw = planMenuDraw(pool.candidates, history.map((h) => h.id), {
      sequence: revealKey,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    if (!draw) return
    const token = Symbol('menu-draw')
    pendingDraw.current = { token, timer: null }
    setOptionsOpen(false)
    setFreshDraw(false)
    if (!draw.reel) {
      applyWinner(draw.winner)
      // An instant draw has no timer to clear; block a second click within the
      // same event turn, then allow deliberate subsequent draws.
      queueMicrotask(() => {
        if (pendingDraw.current?.token === token) pendingDraw.current = null
      })
      return
    }

    setAnnouncement((prev) => ({ id: prev.id, text: '' }))
    setReel(draw.reel)
    const timer = window.setTimeout(() => {
      if (pendingDraw.current?.token !== token) return
      pendingDraw.current = null
      applyWinner(draw.winner)
    }, MENU_REEL_DURATION_MS)
    pendingDraw.current.timer = timer
  }

  const handleSelectHistory = (item: MenuCandidate) => {
    if (pendingDraw.current || !pool.candidates.some((candidate) => candidate.id === item.id)) return
    setFreshDraw(false)
    setCurrent(item)
    setRevealKey((n) => n + 1)
    setAnnouncement((prev) => ({ id: prev.id + 1, text: `${item.dishName}의 이전 추천을 다시 보여 드려요.` }))
  }

  const handleReset = () => {
    clearRecommendation()
    setMealTime('ANY')
    setPartySize('2')
    setBudget('ANY')
    setExcluded([])
  }

  const switchMode = (next: Mode) => {
    if (next === mode) return
    if (next === 'menu') nearby.current?.reset()
    clearTimers()
    setReel(null)
    setFreshDraw(false)
    setMode(next)
  }
  const allExcluded = excluded.length >= MENU_CATEGORIES.length
  const shuffling = reel !== null

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>오늘의 메뉴 추천</h1>
        <p className={styles.subtitle}>
          먹고 싶은 메뉴를 뽑거나, 지금 내 주변에서 함께 갈 식당을 찾아보세요.
        </p>
        <p id="nearby-location-notice" className={styles.locationNotice}>
          ‘내 위치로 식당 찾기’를 누르고 위치를 허용하면 현재 좌표를 카카오맵에 보내 반경 1.5km 안의 식당을 찾아요. 이음은 위치와 검색 결과를 저장하지 않아요.
        </p>
      </header>

      <SegmentedTabs label="추천 방식" items={modes} value={mode} onChange={switchMode} renderPanel={(id, active) => id === 'nearby' ? (
        // Keep the controller ready for the tab's click. Hidden panels are inert;
        // leaving this mode clears the request and all transient results.
        loading ? null : <NearbyRecommendations key={user?.id ?? 'guest'} ref={nearby} />
      ) : !active ? null : (
      <div className={styles.layout}>
        <Card as="section" padding="lg" className={styles.formCard} aria-labelledby="recommend-options-title">
          <h2 id="recommend-options-title" className={styles.sectionLabel}>빠른 메뉴 추천</h2>
          <div className={styles.poolSummary} role="status">
            <span>현재 추천 후보</span>
            <strong>{`${pool.candidates.length}개 메뉴 대기 중`}</strong>
          </div>

          <div className={styles.submitRow}>
            <Button
              onClick={handleRecommend}
              disabled={pool.candidates.length === 0 || shuffling}
              loading={shuffling}
              loadingText="메뉴 고르는 중…"
              icon={current ? <RefreshCw size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
            >
              {current ? '다른 메뉴 다시 뽑기' : '오늘의 메뉴 추천받기'}
            </Button>
            {(mealTime !== 'ANY' || partySize !== '2' || budget !== 'ANY' || excluded.length > 0) && (
              <Button variant="secondary" onClick={handleReset} disabled={shuffling}>
                조건 초기화
              </Button>
            )}
          </div>
          <button className={styles.optionsToggle} type="button" disabled={shuffling} aria-expanded={optionsOpen}
            aria-controls="recommend-optional-filters" onClick={() => setOptionsOpen((open) => !open)}>
            {optionsOpen ? '추천 조건 접기' : '추천 조건 설정 (선택 사항)'}
          </button>
          <div id="recommend-optional-filters" className={styles.filters} hidden={!optionsOpen}>
          <div className={styles.section} role="group" aria-label="식사 시간대">
            <span className={styles.sectionLabel}>식사 시간대</span>
            <div className={styles.chips}>
              {MEAL_TIME_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  size="sm"
                  pressed={mealTime === opt.value}
                  disabled={shuffling}
                  onPressedChange={() => { clearRecommendation(); setMealTime(opt.value) }}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className={styles.section} role="group" aria-label="함께할 인원">
            <span className={styles.sectionLabel}>함께할 인원</span>
            <div className={styles.chips}>
              {PARTY_SIZE_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  size="sm"
                  pressed={partySize === opt.value}
                  disabled={shuffling}
                  onPressedChange={() => { clearRecommendation(); setPartySize(opt.value) }}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className={styles.section} role="group" aria-label="1인 예산">
            <span className={styles.sectionLabel}>1인 예산</span>
            <div className={styles.chips}>
              {BUDGET_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  size="sm"
                  pressed={budget === opt.value}
                  disabled={shuffling}
                  onPressedChange={() => { clearRecommendation(); setBudget(opt.value) }}
                >
                  {opt.label}
                </Chip>
              ))}
            </div>
          </div>

          <div className={styles.section} role="group" aria-label="제외할 메뉴">
            <span className={styles.sectionLabel}>오늘 안 당기는 메뉴 제외</span>
            <span className={styles.sectionHint}>선택한 메뉴는 추천 후보에서 제외돼요.</span>
            <div className={styles.chips}>
              {MENU_CATEGORIES.map((category) => (
                <Chip
                  key={category}
                  size="sm"
                  pressed={excluded.includes(category)}
                  disabled={shuffling}
                  onPressedChange={() => toggleExcluded(category)}
                >
                  {category}
                </Chip>
              ))}
            </div>
          </div>

          </div>
        </Card>

        <section className={styles.resultArea} ref={resultArea} aria-label="메뉴 추천 결과">
          <p className="visually-hidden" role="status" aria-atomic="true" data-testid="menu-announcement">
            <span key={announcement.id}>{announcement.text}</span>
          </p>
          {allExcluded ? (
            <EmptyState
              title="모든 메뉴가 제외되었어요"
              description="제외할 메뉴를 하나 이상 해제하면 바로 추천해 드릴 수 있어요."
              action={
                <Button variant="secondary" onClick={() => { clearRecommendation(); setExcluded([]) }}>
                  제외 메뉴 모두 해제
                </Button>
              }
            />
          ) : pool.candidates.length === 0 ? (
            <EmptyState
              title="예산과 제외 조건에 맞는 메뉴가 없어요"
              description="예산을 높이거나 제외한 메뉴를 다시 포함하면 추천받을 수 있어요."
              action={<Button variant="secondary" onClick={handleReset}>조건 초기화</Button>}
            />
          ) : reel ? (
            <Card padding="none" className={`${styles.resultCard} ${styles.reelCard}`} aria-busy="true">
              <MenuReel plan={reel} />
            </Card>
          ) : current ? (
            <Card key={revealKey} padding="none" className={`${styles.resultCard} ${freshDraw ? styles.resultRevealed : ''}`} data-testid="menu-result" data-menu-id={current.id}>
              <div className={styles.artworkWrap}>
                <MenuCandidateArtwork item={current} className={styles.artwork} />
                {freshDraw && <MenuRevealCelebration />}
              </div>
              <div className={styles.resultBody}>
                <div className={styles.resultTop}>
                  <Badge variant="open">{current.category}</Badge>
                  <span className={styles.costTag}>{current.costRange}</span>
                </div>
                <h2 className={styles.dishTitle}>{current.dishName}</h2>
                <p className={styles.reason}>{current.reason}</p>
                {pool.relaxed && (
                  <p className={styles.relaxedNote}>
                    시간대·인원에 딱 맞는 메뉴가 없어 이 두 조건만 완화했어요. 예산과 제외 메뉴는 지켰어요.
                  </p>
                )}
                <div className={styles.resultActions}>
                  <ButtonLink
                    to={`/?menu=${encodeURIComponent(current.category)}&status=OPEN`}
                    icon={<Compass size={16} aria-hidden="true" />}
                  >
                    이 메뉴로 열린 모임 보기
                  </ButtonLink>
                  <ButtonLink
                    to={buildMeetingLinkFromRecommendation(current)}
                    variant="secondary"
                    icon={<Plus size={16} aria-hidden="true" />}
                  >
                    이 메뉴로 모임 만들기
                  </ButtonLink>
                </div>
              </div>
            </Card>
          ) : (
            <Card padding="lg">
              <EmptyState
                title="아직 추천 전이에요"
                description="기본 조건 그대로 버튼을 누르면 지금 함께 먹기 좋은 메뉴를 바로 뽑아 드려요."
              />
            </Card>
          )}

          {history.length > 0 && (
            <Card as="section" padding="md" className={styles.historyCard} aria-label="최근 추천 기록">
              <h3 className={styles.historyTitle}>최근 추천 기록 ({history.length}) · 눌러서 다시 보기</h3>
              <ul className={styles.historyList}>
                {history.map((item) => {
                  const isActive = current?.id === item.id
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={shuffling || !pool.candidates.some((candidate) => candidate.id === item.id)}
                        className={`${styles.historyButton} ${isActive ? styles.historyButtonActive : ''}`}
                        aria-current={isActive ? 'true' : undefined}
                        onClick={() => handleSelectHistory(item)}
                      >
                        <span className={styles.historyDish}>{item.dishName}</span>
                        <Badge variant={isActive ? 'open' : 'neutral'}>{item.category}</Badge>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </section>
        <FoodPhotoGallery />
      </div>
      )} />
    </div>
  )
}
