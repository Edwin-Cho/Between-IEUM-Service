import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Compass, LoaderCircle, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, Chip, EmptyState } from '../components/ui'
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

const MAX_HISTORY = 5

export default function RecommendPage() {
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

  const allExcluded = excluded.length >= MENU_CATEGORIES.length
  const shuffling = reel !== null

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>오늘의 메뉴 추천</h1>
        <p className={styles.subtitle}>
          오늘 함께 먹을 메뉴를 골라 보세요. 식당을 찾으려면 <Link className={styles.discoveryLink} to="/restaurants">맛집 탐방으로</Link>
        </p>
      </header>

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
              className={styles.drawButton}
              disabled={pool.candidates.length === 0}
              aria-disabled={shuffling || undefined}
              aria-busy={shuffling || undefined}
              icon={shuffling ? <LoaderCircle size={18} aria-hidden="true" className={styles.drawSpinner} /> : current ? <RefreshCw size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
            >
              {shuffling ? '메뉴 고르는 중…' : current ? '다른 메뉴 다시 뽑기' : '오늘의 메뉴 추천받기'}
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

        <section className={styles.resultArea} aria-label="메뉴 추천 결과">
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
          ) : (
            <Card padding="none" className={pool.relaxed ? [styles.resultCard, styles.relaxedStage].join(' ') : styles.resultCard} data-testid="menu-stage">
              {reel ? (
                <div className={styles.reelCard} aria-busy="true"><MenuReel plan={reel} /></div>
              ) : current ? (
                <div key={revealKey} className={styles.winner} data-testid="menu-result" data-menu-id={current.id}>
                  <div className={styles.resultSummary}>
                    <div className={styles.artworkWrap}>
                      <MenuCandidateArtwork item={current} className={styles.artwork} />
                      {freshDraw && <MenuRevealCelebration />}
                    </div>
                    <div className={styles.resultBody}>
                      <Badge variant="open">{current.category}</Badge>
                      <h2 className={styles.dishTitle}>{current.dishName}</h2>
                      <span className={styles.costTag}>{current.costRange}</span>
                    </div>
                  </div>
                  <p className={styles.reason}>{current.reason}</p>
                  {pool.relaxed && (
                    <p className={styles.relaxedNote}>
                      시간대·인원에 딱 맞는 메뉴가 없어 이 두 조건만 완화했어요. 예산과 제외 메뉴는 지켰어요.
                    </p>
                  )}
                  <div className={styles.resultActions}>
                    <ButtonLink to={`/?menu=${encodeURIComponent(current.category)}&status=OPEN`}
                      icon={<Compass size={16} aria-hidden="true" />}>
                      이 메뉴로 열린 모임 보기
                    </ButtonLink>
                    <ButtonLink to={buildMeetingLinkFromRecommendation(current)} variant="secondary"
                      icon={<Plus size={16} aria-hidden="true" />}>
                      이 메뉴로 모임 만들기
                    </ButtonLink>
                  </div>
                </div>
              ) : (
                <div className={styles.idle}>
                  <Sparkles size={30} aria-hidden="true" />
                  <h2>아직 추천 전이에요</h2>
                  <p>버튼을 누르면 오늘 함께 먹을 메뉴를 여기서 보여 드려요.</p>
                </div>
              )}
            </Card>
          )}

          <Card as="section" padding="md" className={styles.historyCard} aria-label="최근 추천 기록">
            <h3 className={styles.historyTitle}>최근 추천 기록 ({history.length})</h3>
            {history.length === 0 ? (
              <p className={styles.historyEmpty}>뽑은 메뉴를 최대 5개까지 다시 볼 수 있어요.</p>
            ) : (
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
            )}
          </Card>
        </section>
        <FoodPhotoGallery />
      </div>
    </div>
  )
}
