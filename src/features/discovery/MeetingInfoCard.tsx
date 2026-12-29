import { Card } from '../../components/ui'
import { dataSourceMode } from '../../services'
import type { Meeting, Profile } from '../../types/domain'
import { MeetingLocationMap } from '../maps/MeetingLocationMap'
import { ProfileAvatar } from '../auth/ProfileAvatar'
import { formatCost, formatMeetAtLong, placeOf, regionOf } from './format'
import { MeetingArtwork } from './MeetingArtwork'
import styles from './MeetingDetail.module.css'

export function MeetingInfoCard({ meeting, host }: { meeting: Meeting; host: Profile | null }) {
  const region = regionOf(meeting.location)
  const place = placeOf(meeting.location)
  const demoPortrait = dataSourceMode === 'mock' && !host?.avatarUrl ? host?.demoHostPortraitUrl : null
  const tiles = [
    { label: '일시', value: formatMeetAtLong(meeting.meetAt) },
    { label: '장소', value: place === meeting.location ? place : `${region} · ${place}` },
    { label: '메뉴', value: meeting.menuName?.trim() || meeting.menuCategory },
    { label: '예상 비용', value: formatCost(meeting.estimatedCost) },
  ]

  return (
    <Card as="article" padding="lg" className={styles.info} aria-labelledby="meeting-info-title">
      <h2 id="meeting-info-title" className={styles.sectionTitle}>
        모임 정보
      </h2>
      <div className={styles.overview}>
        <MeetingArtwork meeting={meeting} className={styles.photo} />
        <dl className={styles.tiles}>
          {tiles.map((t) => (
            <div key={t.label} className={styles.tile}>
              <dt className={styles.tileLabel}>{t.label}</dt>
              <dd className={styles.tileValue}>{t.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <MeetingLocationMap locationPin={meeting.locationPin} location={meeting.location} />

      <h2 className={styles.sectionTitle}>모임 소개</h2>
      <p className={styles.description}>{meeting.description || '소개가 아직 없어요.'}</p>

      {host && (
        <div className={styles.host}>
          <ProfileAvatar className={styles.avatar} name={host.nickname} avatarUrl={host.avatarUrl ?? demoPortrait} />
          <div>
            <p className={styles.hostName}>{host.nickname}</p>
            <p className={styles.hostRole}>모임 호스트{demoPortrait && ' · AI 예시 사진'}</p>
          </div>
        </div>
      )}
    </Card>
  )
}
