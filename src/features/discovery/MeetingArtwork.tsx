import { useState } from 'react'
import { CategoryArtwork } from '../../components/ui'
import { dataSourceMode } from '../../services'
import type { Meeting } from '../../types/domain'
import { seedMeetingPhoto } from './studioSceneModel'
import styles from './ScenePhotos.module.css'

export function MeetingArtwork({ meeting, className, loading = 'lazy' }: {
  meeting: Pick<Meeting, 'id' | 'menuCategory' | 'menuName' | 'menuPhotoUrl'>
  className: string
  loading?: 'eager' | 'lazy'
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const uploaded = meeting.menuPhotoUrl // derived/validated by the repository, never a user-entered URL
  if (uploaded && uploaded !== failedUrl) return (
    <div className={`${styles.frame} ${className}`}>
      <img src={uploaded} alt={(meeting.menuName || meeting.menuCategory) + ' · 호스트가 등록한 메뉴 사진'}
        width={512} height={384} loading={loading} decoding="async" onError={() => setFailedUrl(uploaded)} />
    </div>
  )
  // An unknown dish (or unavailable upload) must not be illustrated as a different dish.
  if (meeting.menuName?.trim() || uploaded) return <CategoryArtwork category="기타" className={className} loading={loading} />
  const sample = seedMeetingPhoto(dataSourceMode, meeting.id, meeting.menuCategory)
  if (!sample) return <CategoryArtwork category={meeting.menuCategory} className={className} loading={loading} />
  return (
    <div className={`${styles.frame} ${className}`}>
      <img src={sample.src} alt={sample.label + ' 예시'} width={640} height={480} loading={loading} decoding="async" />
      <span className={styles.tag}>AI 예시</span>
    </div>
  )
}
