import type { MenuCategory } from '../../types/domain'
import bossam from '../../assets/ieum/cat-bossam.jpg'
import chinese from '../../assets/ieum/cat-chinese.jpg'
import dakgalbi from '../../assets/ieum/cat-dakgalbi.jpg'
import etc from '../../assets/ieum/cat-etc.jpg'
import japanese from '../../assets/ieum/cat-japanese.jpg'
import jeongol from '../../assets/ieum/cat-jeongol.jpg'
import samgyeopsal from '../../assets/ieum/cat-samgyeopsal.jpg'
import western from '../../assets/ieum/cat-western.jpg'
import hero from '../../assets/ieum/hero-ieum-together.jpg'
import mascotEmpty from '../../assets/ieum/mascot-empty.jpg'
import mascotWelcome from '../../assets/ieum/mascot-welcome.jpg'

/** 메뉴 카테고리별 3D 음식 이미지 (specs/v0.2/assets, 640×480) */
export const CATEGORY_ARTWORK: Record<MenuCategory, string> = {
  삼겹살: samgyeopsal,
  닭갈비: dakgalbi,
  전골: jeongol,
  보쌈: bossam,
  일식: japanese,
  중식: chinese,
  양식: western,
  기타: etc,
}

export type BrandArtworkVariant = 'hero' | 'empty' | 'welcome'

/** 브랜드 마스코트 이미지 — width·height 는 원본 크기 (레이아웃 흔들림 방지) */
export const BRAND_ARTWORK: Record<BrandArtworkVariant, { src: string; width: number; height: number }> = {
  hero: { src: hero, width: 1200, height: 675 },
  empty: { src: mascotEmpty, width: 640, height: 640 },
  welcome: { src: mascotWelcome, width: 640, height: 480 },
}
