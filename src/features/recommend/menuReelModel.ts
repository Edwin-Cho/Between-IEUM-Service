import { pickNextMenu, type MenuCandidate } from './menuCatalog'

export const MENU_REEL_TRAVEL_MS = 1420
export const MENU_REEL_SETTLE_MS = 160
export const MENU_REEL_DURATION_MS = MENU_REEL_TRAVEL_MS + MENU_REEL_SETTLE_MS

export interface MenuReelPlan {
  items: readonly MenuCandidate[]
  startIndex: number
  stopIndex: number
}

interface DrawOptions {
  sequence?: number
  reducedMotion?: boolean
  random?: () => number
}

/**
 * Winner selection is independent from presentation. The visual reel is laid
 * out backwards from the already-selected winner, using only eligible items,
 * and consumes no additional random numbers.
 */
export function planMenuDraw(
  candidates: readonly MenuCandidate[],
  recentIds: readonly string[],
  options: DrawOptions = {},
): { winner: MenuCandidate; reel: MenuReelPlan | null } | null {
  const winner = pickNextMenu(candidates, recentIds, options.random)
  if (!winner) return null
  const distinct = [...new Map(candidates.map((item) => [item.id, item])).values()]
  if (options.reducedMotion || distinct.length <= 1) return { winner, reel: null }

  const startIndex = 1
  const stopIndex = 11
  const items = new Array<MenuCandidate>(stopIndex + 2)
  items[stopIndex] = winner
  // Include one neighbour beyond both ends so the centre selection has context.
  const sequence = Math.abs(Math.floor(options.sequence ?? 0)) || 0
  const beside = (neighbor: MenuCandidate, index: number) => {
    const alternatives = distinct.filter((item) => item.id !== neighbor.id)
    return alternatives[(index + sequence) % alternatives.length]
  }
  for (let i = stopIndex - 1; i >= 0; i--) items[i] = beside(items[i + 1], i)
  items[stopIndex + 1] = beside(winner, stopIndex + 1)
  return { winner, reel: { items, startIndex, stopIndex } }
}
