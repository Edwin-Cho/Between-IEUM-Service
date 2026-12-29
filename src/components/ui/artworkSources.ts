import type { MenuCategory } from '../../types/domain'
import hero from '../../assets/ieum/hero-ieum-together.jpg'
import mascotEmpty from '../../assets/ieum/mascot-empty.jpg'
import mascotWelcome from '../../assets/ieum/mascot-welcome.jpg'

/** AI-generated category examples, not photos supplied by a host or a restaurant. */
export const CATEGORY_ARTWORK: Record<MenuCategory, string | null> = {
  삼겹살: '/demo-media/menu-sets/rec-samgyeop-1.webp',
  닭갈비: '/demo-media/menu-sets/rec-dakgalbi-1.webp',
  전골: '/demo-media/menu-sets/rec-jeongol-1.webp',
  보쌈: '/demo-media/menu-sets/rec-bossam-1.webp',
  일식: '/demo-media/menu-sets/rec-japanese-1.webp',
  중식: '/demo-media/menu-sets/rec-chinese-1.webp',
  양식: '/demo-media/menu-sets/rec-western-1.webp',
  기타: null,
}

export type BrandArtworkVariant = 'hero' | 'empty' | 'welcome'

/** 브랜드 마스코트 이미지 — width·height 는 원본 크기 (레이아웃 흔들림 방지) */
export const BRAND_ARTWORK: Record<BrandArtworkVariant, { src: string; width: number; height: number }> = {
  hero: { src: hero, width: 1200, height: 675 },
  empty: { src: mascotEmpty, width: 640, height: 640 },
  welcome: { src: mascotWelcome, width: 640, height: 480 },
}
