import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Card, Chip } from '../../components/ui'
import { FOOD_PHOTO_GROUPS, foodPhotoUrl } from './foodPhotos'
import styles from './FoodPhotos.module.css'

export function FoodPhotoGallery() {
  const [open, setOpen] = useState(false)
  const [groupIndex, setGroupIndex] = useState(0)
  const group = FOOD_PHOTO_GROUPS[groupIndex]
  const panelId = useId()

  return (
    <Card as="section" padding="none" className={styles.gallery} aria-label="메뉴 사진첩">
      <h2 className={styles.galleryHeading}>
        <button type="button" className={styles.galleryToggle} aria-expanded={open} aria-controls={panelId}
          onClick={() => setOpen(!open)}>
          <img className={styles.cover} src={foodPhotoUrl(FOOD_PHOTO_GROUPS[0].photos[0])}
            width={56} height={56} alt="" loading="lazy" decoding="async" />
          <span>
            <span className={styles.eyebrow}>AI 예시 이미지</span>
            <span className={styles.galleryTitle}>메뉴 사진첩</span>
          </span>
          <ChevronDown className={styles.chevron} size={18} aria-hidden="true" />
        </button>
      </h2>
      <div id={panelId} hidden={!open}>
        {open && (
          <div className={styles.galleryBody}>
            <p className={styles.galleryNote}>음식 종류별로 둘러봐요. 실제 식당에서 찍은 사진이나 카카오맵 검색 결과가 아니에요.</p>
            <div className={styles.choices} role="group" aria-label="사진첩 음식 종류">
              {FOOD_PHOTO_GROUPS.map((option, i) => (
                <Chip key={option.label} size="sm" pressed={groupIndex === i} onPressedChange={() => setGroupIndex(i)}>
                  {option.label}
                </Chip>
              ))}
            </div>
            <ul className={styles.grid} aria-label={`${group.label} 메뉴 예시`}>
              {group.photos.map((photo) => (
                <li key={photo.slug}>
                  <figure className={styles.tile}>
                    <img className={styles.tilePhoto} src={foodPhotoUrl(photo)} alt="" loading="lazy" decoding="async" />
                    <figcaption className={styles.tileTitle}>{photo.name}</figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  )
}
