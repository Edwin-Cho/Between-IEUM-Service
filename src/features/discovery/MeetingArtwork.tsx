import { CategoryArtwork } from '../../components/ui'
import { dataSourceMode } from '../../services'
import type { Meeting } from '../../types/domain'
import { seedMeetingPhoto } from './studioSceneModel'
import styles from './ScenePhotos.module.css'

export function MeetingArtwork({ meeting, className, loading = 'lazy' }: {
  meeting: Pick<Meeting, 'id' | 'menuCategory'>
  className: string
  loading?: 'eager' | 'lazy'
}) {
  const sample = seedMeetingPhoto(dataSourceMode, meeting.id, meeting.menuCategory)
  if (!sample) return <CategoryArtwork category={meeting.menuCategory} className={className} loading={loading} />
  return (
    <div className={`${styles.frame} ${className}`}>
      <img src={sample.src} alt={sample.label + ' 예시'} width={640} height={480} loading={loading} decoding="async" />
      <span className={styles.tag}>AI 예시</span>
    </div>
  )
}
