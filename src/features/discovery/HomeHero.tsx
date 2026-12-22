import type { MouseEvent } from 'react'
import { ButtonLink } from '../../components/ui'
import heroImage from '../../assets/ieum/hero-ieum-together.jpg'
import styles from './HomeHero.module.css'

export const FEED_TITLE_ID = 'feed-title'

/** "모임 둘러보기" — 피드 제목으로 스크롤(움직임 줄이기 설정 존중) + 포커스 이동 */
function goToFeed(e: MouseEvent<HTMLAnchorElement>) {
  const target = document.getElementById(FEED_TITLE_ID)
  if (!target) return
  e.preventDefault()
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
  target.focus({ preventScroll: true })
}

/**
 * B안 마스코트 히어로 — 모래색 바탕(--color-hero) 위 왼쪽 글, 오른쪽 마스코트 그림.
 * 그림 가장자리는 둥근 마스크로 바탕에 녹아듦. 900px 미만은 글 → 그림 순서로 쌓음.
 */
export function HomeHero({ createHref }: { createHref: string }) {
  return (
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.copy}>
        <p className={styles.label}>식사 모임 매칭 서비스</p>
        <h1 id="home-hero-title" className={styles.title}>
          혼자보다 함께,
          <br />
          자연스럽게.
        </h1>
        <p className={styles.lead}>같은 시간과 장소, 원하는 메뉴로 함께 먹을 사람을 찾아 1/N로 모임을 만들어요.</p>
        <div className={styles.actions}>
          <a href={`#${FEED_TITLE_ID}`} className={styles.primary} onClick={goToFeed}>
            모임 둘러보기
          </a>
          <ButtonLink to={createHref} variant="secondary" className={styles.secondary}>
            모임 만들기
          </ButtonLink>
        </div>
      </div>
      <img
        className={styles.visual}
        src={heroImage}
        alt="흰색 마스코트와 코랄색 마스코트가 식사·커피·여행·운동 아이콘이 달린 붉은 끈으로 서로 이어져 있는 그림"
        width={1200}
        height={675}
        loading="eager"
        decoding="async"
      />
    </section>
  )
}
