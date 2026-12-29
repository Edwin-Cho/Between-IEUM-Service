import type { MenuCandidate } from './menuCatalog'
import { menuSetPhotoUrl } from './menuSetPhotos'
import styles from './FoodPhotos.module.css'

/** Both the reel and selected result illustrate the complete, named menu set. */
export function MenuCandidateArtwork({ item, className }: {
  item: MenuCandidate
  className?: string
}) {
  return (
    <figure className={`${styles.dishFigure} ${className ?? ''}`}>
      <img className={styles.dishPhoto} src={menuSetPhotoUrl(item.id)} alt="" loading="eager" decoding="async" />
      <figcaption className={styles.photoCaption}>AI 예시 이미지</figcaption>
    </figure>
  )
}
