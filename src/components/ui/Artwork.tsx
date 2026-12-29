import { UtensilsCrossed } from 'lucide-react'
import type { MenuCategory } from '../../types/domain'
import { BRAND_ARTWORK, CATEGORY_ARTWORK, type BrandArtworkVariant } from './artworkSources'
import styles from './Artwork.module.css'

export interface CategoryArtworkProps {
  category: MenuCategory
  loading?: 'lazy' | 'eager'
  alt?: string
  className?: string
}

/** A labeled example for a category. Do not imply that it depicts this host's actual menu. */
export function CategoryArtwork({ category, loading = 'lazy', alt = '', className }: CategoryArtworkProps) {
  const src = CATEGORY_ARTWORK[category]
  return (
    <div className={[styles.frame, className].filter(Boolean).join(' ')}>
      {src ? <>
        <img className={styles.image} src={src} alt={alt} width={640} height={480} loading={loading} decoding="async" />
        <span className={styles.tag}>AI 메뉴 예시</span>
      </> : (
        <span className={styles.empty}>
          <UtensilsCrossed size={24} aria-hidden="true" strokeWidth={1.5} />
          메뉴 사진 없음
        </span>
      )}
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
