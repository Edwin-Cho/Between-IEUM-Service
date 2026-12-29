import { useEffect, useMemo, useRef, useState } from 'react'
import { Compass, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, CategoryArtwork, Chip, EmptyState } from '../components/ui'
import { MENU_CATEGORIES, type MenuCategory } from '../types/domain'
import {
  BUDGET_OPTIONS,
  buildMeetingLinkFromRecommendation,
  filterMenuCandidates,
  MEAL_TIME_OPTIONS,
  PARTY_SIZE_OPTIONS,
  pickNextMenu,
  type BudgetOption,
  type MealTimeOption,
  type MenuCandidate,
  type PartySizeOption,
} from '../features/recommend/menuCatalog'
import styles from '../features/recommend/RecommendPage.module.css'

const MAX_HISTORY = 5
const REEL_DELAYS_MS = [75, 90, 110, 135, 165]

export default function RecommendPage() {
  const [mealTime, setMealTime] = useState<MealTimeOption>('ANY')
  const [partySize, setPartySize] = useState<PartySizeOption>('2')
  const [budget, setBudget] = useState<BudgetOption>('ANY')
  const [excluded, setExcluded] = useState<MenuCategory[]>([])
  const [current, setCurrent] = useState<MenuCandidate | null>(null)
  const [revealKey, setRevealKey] = useState(0)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [history, setHistory] = useState<MenuCandidate[]>([])
  const [reelPreview, setReelPreview] = useState<{ item: MenuCandidate; step: number } | null>(null)
  const timersRef = useRef<number[]>([])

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
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }

  useEffect(() => clearTimers, [])

  const clearRecommendation = () => {
    clearTimers()
    setReelPreview(null)
    setCurrent(null)
  }

  const toggleExcluded = (category: MenuCategory) => {
    clearRecommendation()
    setExcluded((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]))
  }

  const applyWinner = (picked: MenuCandidate) => {
    setReelPreview(null)
    setCurrent(picked)
    setRevealKey((n) => n + 1)
    setHistory((prev) => [picked, ...prev.filter((item) => item.id !== picked.id)].slice(0, MAX_HISTORY))
  }

  const handleRecommend = () => {
    if (pool.candidates.length === 0 || reelPreview !== null) {
      setCurrent(null)
      return
    }
    const winner = pickNextMenu(
      pool.candidates,
      history.map((h) => h.id),
    )
    if (!winner) return
    setOptionsOpen(false)

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reducedMotion || pool.candidates.length === 1) {
      applyWinner(winner)
      return
    }

    clearTimers()
    setReelPreview({ item: pool.candidates[0] ?? winner, step: 0 })
    let elapsed = 0
    REEL_DELAYS_MS.forEach((delay, step) => {
      const candidate = pool.candidates[(step + revealKey) % pool.candidates.length] ?? winner
      const id = window.setTimeout(() => {
        setReelPreview({ item: candidate, step })
      }, elapsed)
      timersRef.current.push(id)
      elapsed += delay
    })

    const finishId = window.setTimeout(() => {
      applyWinner(winner)
      timersRef.current = []
    }, elapsed)
    timersRef.current.push(finishId)
  }

  const handleSelectHistory = (item: MenuCandidate) => {
    if (!pool.candidates.some((candidate) => candidate.id === item.id)) return
    clearTimers()
    setReelPreview(null)
    setCurrent(item)
    setRevealKey((n) => n + 1)
  }

  const handleReset = () => {
    clearRecommendation()
    setMealTime('ANY')
    setPartySize('2')
    setBudget('ANY')
    setExcluded([])
  }

  const allExcluded = excluded.length >= MENU_CATEGORIES.length
  const shuffling = reelPreview !== null

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>오늘의 메뉴 추천</h1>
        <p className={styles.subtitle}>
          시간대와 인원, 예산만 골라 주세요. 함께 나눠 먹기 좋은 메뉴를 추천하고 바로 모임으로 연결해 드려요.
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
          <button className={styles.optionsToggle} type="button" aria-expanded={optionsOpen}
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

        <section className={styles.page} aria-live="polite" aria-atomic="true">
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
          ) : reelPreview ? (
            <Card padding="none" className={styles.resultCard}>
              <div className={styles.reelOverlay}>
                <RefreshCw size={28} aria-hidden="true" className={styles.reelSpinner} />
                <span className={styles.reelLabel}>조건에 맞는 오늘의 한상을 고르고 있어요</span>
                <div key={reelPreview.step} className={styles.reelDish}>
                  {reelPreview.item.dishName}
                </div>
                <Badge variant="neutral">{reelPreview.item.category}</Badge>
              </div>
            </Card>
          ) : current ? (
            <Card key={revealKey} padding="none" className={`${styles.resultCard} ${styles.resultRevealed}`}>
              <div className={styles.artworkWrap}>
                <CategoryArtwork category={current.category} className={styles.artwork} loading="eager" />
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
      </div>
    </div>
  )
}
