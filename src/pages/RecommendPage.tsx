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

export default function RecommendPage() {
  const [mealTime, setMealTime] = useState<MealTimeOption>('ANY')
  const [partySize, setPartySize] = useState<PartySizeOption>('2')
  const [budget, setBudget] = useState<BudgetOption>('ANY')
  const [excluded, setExcluded] = useState<MenuCategory[]>([])
  const [current, setCurrent] = useState<MenuCandidate | null>(null)
  const [relaxedUsed, setRelaxedUsed] = useState(false)
  const [history, setHistory] = useState<MenuCandidate[]>([])
  const [shuffling, setShuffling] = useState(false)
  const timerRef = useRef<number | null>(null)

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

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    }
  }, [])

  const toggleExcluded = (category: MenuCategory) => {
    setExcluded((prev) => (prev.includes(category) ? prev.filter((c) => c !== category) : [...prev, category]))
  }

  const commitPick = () => {
    const picked = pickNextMenu(
      pool.candidates,
      history.map((h) => h.id),
    )
    if (!picked) {
      setCurrent(null)
      return
    }
    setCurrent(picked)
    setRelaxedUsed(pool.relaxed)
    setHistory((prev) => [picked, ...prev.filter((item) => item.id !== picked.id)].slice(0, MAX_HISTORY))
  }

  const handleRecommend = () => {
    if (pool.candidates.length === 0) {
      setCurrent(null)
      return
    }
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    if (reducedMotion) {
      commitPick()
      return
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    setShuffling(true)
    timerRef.current = window.setTimeout(() => {
      commitPick()
      setShuffling(false)
      timerRef.current = null
    }, 180)
  }

  const handleReset = () => {
    setMealTime('ANY')
    setPartySize('2')
    setBudget('ANY')
    setExcluded([])
  }

  const allExcluded = excluded.length >= MENU_CATEGORIES.length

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
          <h2 id="recommend-options-title" className={styles.sectionLabel}>
            추천 조건 (선택 사항)
          </h2>

          <div className={styles.section} role="group" aria-label="식사 시간대">
            <span className={styles.sectionLabel}>식사 시간대</span>
            <div className={styles.chips}>
              {MEAL_TIME_OPTIONS.map((opt) => (
                <Chip
                  key={opt.value}
                  size="sm"
                  pressed={mealTime === opt.value}
                  onPressedChange={() => setMealTime(opt.value)}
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
                  onPressedChange={() => setPartySize(opt.value)}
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
                  onPressedChange={() => setBudget(opt.value)}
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
                  onPressedChange={() => toggleExcluded(category)}
                >
                  {category}
                </Chip>
              ))}
            </div>
          </div>

          <div className={styles.submitRow}>
            <Button
              onClick={handleRecommend}
              disabled={allExcluded || shuffling}
              icon={current ? <RefreshCw size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
            >
              {current ? '다른 메뉴 다시 뽑기' : '오늘의 메뉴 추천받기'}
            </Button>
            {(mealTime !== 'ANY' || partySize !== '2' || budget !== 'ANY' || excluded.length > 0) && (
              <Button variant="secondary" onClick={handleReset}>
                조건 초기화
              </Button>
            )}
          </div>
        </Card>

        <section className={styles.page} aria-live="polite" aria-atomic="true">
          {allExcluded ? (
            <EmptyState
              title="모든 메뉴가 제외되었어요"
              description="제외할 메뉴를 하나 이상 해제하면 바로 추천해 드릴 수 있어요."
              action={
                <Button variant="secondary" onClick={() => setExcluded([])}>
                  제외 메뉴 모두 해제
                </Button>
              }
            />
          ) : current ? (
            <Card padding="none" className={`${styles.resultCard} ${shuffling ? styles.shuffling : ''}`}>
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
                {relaxedUsed && (
                  <p className={styles.relaxedNote}>
                    선택한 세부 조건에 딱 맞는 후보가 적어 제외 메뉴를 지키면서 가장 잘 어울리는 메뉴를 골랐어요.
                  </p>
                )}
                <div className={styles.resultActions}>
                  <ButtonLink
                    to={`/?menu=${encodeURIComponent(current.category)}`}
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
                action={
                  <Button onClick={handleRecommend} icon={<Sparkles size={18} aria-hidden="true" />}>
                    오늘의 메뉴 추천받기
                  </Button>
                }
              />
            </Card>
          )}

          {history.length > 0 && (
            <Card as="section" padding="md" className={styles.historyCard} aria-label="최근 추천 기록">
              <h3 className={styles.historyTitle}>최근 추천 기록 ({history.length})</h3>
              <ul className={styles.historyList}>
                {history.map((item) => (
                  <li key={item.id} className={styles.historyItem}>
                    <span className={styles.historyDish}>{item.dishName}</span>
                    <Badge variant="neutral">{item.category}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </section>
      </div>
    </div>
  )
}
