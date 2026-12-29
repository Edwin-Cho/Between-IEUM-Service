import { CategoryArtwork } from '../../components/ui'
import type { MenuCandidate } from './menuCatalog'
import { findFoodPhoto, foodPhotoUrl } from './foodPhotos'
import styles from './FoodPhotos.module.css'

/** Only illustrate a named dish in the recommendation, never an inferred restaurant or entire set. */
export function MenuCandidateArtwork({ item, className, compact = false }: {
  item: MenuCandidate
  className?: string
  compact?: boolean
}) {
  const photo = findFoodPhoto(item.illustration)
  const caption = photo
    ? (compact ? 'AI 예시' : `${photo.name} · AI 예시 이미지`)
    : (compact ? '카테고리 예시' : `${item.category} 카테고리 예시`)
  return (
    <figure className={`${styles.dishFigure} ${className ?? ''}`}>
      {photo
        ? <img className={styles.dishPhoto} src={foodPhotoUrl(photo)} alt="" loading="eager" decoding="async" />
        : <CategoryArtwork category={item.category} loading="eager" />}
      <figcaption className={styles.photoCaption}>{caption}</figcaption>
    </figure>
  )
}
