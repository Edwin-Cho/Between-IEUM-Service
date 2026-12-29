import type { CSSProperties } from 'react'
import { Sparkles } from 'lucide-react'
import { CategoryArtwork } from '../../components/ui'
import { MENU_REEL_DURATION_MS, MENU_REEL_TRAVEL_MS, type MenuReelPlan } from './menuReelModel'
import styles from './RecommendPage.module.css'

/** Decorative reel, with a single stable accessible busy label elsewhere. */
export function MenuReel({ plan }: { plan: MenuReelPlan }) {
  const variables = {
    '--reel-start': plan.startIndex,
    '--reel-stop': plan.stopIndex,
    '--reel-travel-time': `${MENU_REEL_TRAVEL_MS}ms`,
    '--reel-total-time': `${MENU_REEL_DURATION_MS}ms`,
  } as CSSProperties
  return (
    <div className={styles.reelMachine} style={variables} aria-hidden="true" data-testid="menu-reel">
      <div className={styles.reelHeader}>
        <div>
          <span className={styles.reelEyebrow}><Sparkles size={15} /> MENU PICK</span>
          <h2 className={styles.reelHeading}>오늘의 한 상을 고르는 중</h2>
        </div>
        <span className={styles.reelLive}><span /> 셔플 중</span>
      </div>
      <div className={styles.reelStage}>
        <div className={styles.reelTrack} data-testid="menu-reel-track">
          {plan.items.map((item, index) => (
            <div
              key={`${index}-${item.id}`}
              className={styles.reelTile}
              data-menu-id={item.id}
              data-reel-stop={index === plan.stopIndex ? 'true' : undefined}
            >
              <CategoryArtwork category={item.category} className={styles.reelArtwork} loading="eager" />
              <div className={styles.reelTileBody}>
                <span className={styles.reelCategory}>{item.category}</span>
                <span className={styles.reelName}>{item.dishName}</span>
              </div>
            </div>
          ))}
        </div>
        <div className={styles.reelShade} />
        <div className={styles.reelFocus}><i /><i /></div>
      </div>
      <div className={styles.reelProgress} />
      <span className={styles.reelFoot}>조건에 맞는 메뉴 안에서만 골라요</span>
    </div>
  )
}

export function MenuRevealCelebration() {
  return (
    <div className={styles.winDecoration} aria-hidden="true" data-testid="menu-reveal-burst">
      <span className={styles.winBadge}><Sparkles size={17} /> 오늘의 픽!</span>
      {Array.from({ length: 8 }, (_, index) => (
        <i key={index} className={styles.winSpark} style={{ '--spark-i': index } as CSSProperties} />
      ))}
    </div>
  )
}
