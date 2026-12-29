import { useId, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { STORY_PHOTOS } from './studioSceneModel'
import styles from './ScenePhotos.module.css'

export function StoryPhotos() {
  const panelId = useId()
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)
  const scene = STORY_PHOTOS[index]
  const step = (delta: number) => setIndex(i => (i + delta + STORY_PHOTOS.length) % STORY_PHOTOS.length)
  return (
    <section className={styles.optionalAlbum} aria-label="체험용 모임 분위기 사진첩">
      <button type="button" className={styles.albumToggle} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        <span>체험용 모임 사진첩 <small>· AI 예시 {STORY_PHOTOS.length}장</small></span>
        <ChevronDown size={18} aria-hidden="true" className={open ? styles.expanded : undefined} />
      </button>
      <div id={panelId} hidden={!open}>
        {open && <figure className={styles.story} aria-label="이음 모임 분위기 사진첩">
          <img src={scene.src} alt={scene.label} width={1400} height={800} loading="lazy" decoding="async" />
          <figcaption>
            <div>
              <strong aria-live="polite" aria-atomic="true">{scene.label} · {index + 1}/{STORY_PHOTOS.length}</strong>
              <span>AI로 만든 예시예요. 실제 회원이나 모임 사진이 아니에요.</span>
            </div>
            <div className={styles.controls}>
              <button type="button" aria-label="이전 분위기 사진" onClick={() => step(-1)}><ChevronLeft size={18} /></button>
              <button type="button" aria-label="다음 분위기 사진" onClick={() => step(1)}><ChevronRight size={18} /></button>
            </div>
          </figcaption>
        </figure>}
      </div>
    </section>
  )
}
