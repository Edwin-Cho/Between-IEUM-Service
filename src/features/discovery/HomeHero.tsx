import { BRAND_HERO } from './studioSceneModel'
import styles from './HomeHero.module.css'

export const FEED_TITLE_ID = 'feed-title'

/** 브랜드를 짧게 소개하고 바로 아래 실제 모임 목록으로 이어진다. */
export function HomeHero() {
  return (
    <section className={styles.hero} aria-labelledby="home-hero-title">
      <div className={styles.copy}>
        <p className={styles.label}>식사 모임 매칭 서비스</p>
        <h1 id="home-hero-title" className={styles.title}>
          혼자보다 함께,
          <br className={styles.titleBreak} />
          {' '}
          자연스럽게.
        </h1>
        <p className={styles.lead}>원하는 시간과 장소에서 함께 식사해요. 비용은 1/N로.</p>
      </div>
      <figure className={styles.visual}>
        <img src={BRAND_HERO} alt="" width={1400} height={800} loading="eager" decoding="async" />
        <figcaption className={styles.imageCredit}>AI 예시<span className="visually-hidden"> · 실제 회원 사진이 아니에요.</span></figcaption>
      </figure>
    </section>
  )
}
