import type { MenuCategory } from '../../types/domain'
import { BRAND_ARTWORK, CATEGORY_ARTWORK, type BrandArtworkVariant } from './artworkSources'
import styles from './Artwork.module.css'

export interface CategoryArtworkProps {
  category: MenuCategory
  loading?: 'lazy' | 'eager'
  /** 기본은 장식 이미지(alt=""). 제목이 옆에 없을 때만 설명을 넣어 주세요. */
  alt?: string
  /** 폭·모서리 반경만 지정 (틀 비율은 항상 4:3) */
  className?: string
}

/**
 * 메뉴 카테고리 3D 음식 이미지.
 * 원본(640×480)과 같은 4:3 틀에 채우므로 잘림도, 양옆 여백 띠도 없습니다.
 * 카드 썸네일과 상세 사진은 같은 틀을 쓰고 크기만 다르게 둡니다.
 */
export function CategoryArtwork({ category, loading = 'lazy', alt = '', className }: CategoryArtworkProps) {
  const src = CATEGORY_ARTWORK[category] ?? CATEGORY_ARTWORK['기타']
  return (
    <div className={[styles.frame, className].filter(Boolean).join(' ')}>
      <img
        className={styles.image}
        src={src}
        alt={alt}
        width={640}
        height={480}
        loading={loading}
        decoding="async"
      />
    </div>
  )
}

export interface BrandArtworkProps {
  variant: BrandArtworkVariant
  /** 기본은 장식 이미지(alt="") */
  alt?: string
  loading?: 'lazy' | 'eager'
  className?: string
}

/** 크림·코랄 마스코트 브랜드 이미지 (hero 16:9, empty 1:1, welcome 4:3) */
export function BrandArtwork({ variant, alt = '', loading = 'lazy', className }: BrandArtworkProps) {
  const { src, width, height } = BRAND_ARTWORK[variant]
  return (
    <img
      className={[styles.brand, className].filter(Boolean).join(' ')}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      decoding="async"
    />
  )
}
