import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Badge, Card, SeatDots, Skeleton } from '../../components/ui'
import type { Meeting } from '../../types/domain'
import { STATUS_BADGE, formatMeetAt, regionOf } from './format'
import { MeetingArtwork } from './MeetingArtwork'
import styles from './MeetingCard.module.css'

export interface MeetingCardProps {
  meeting: Meeting
  /** 호스트 닉네임 — 아직 모르거나 불러오지 못하면 null */
  hostName?: string | null
  /** 상세로 이동하기 직전 (피드 복귀 위치 저장용) */
  onNavigate?: () => void
  eagerArtwork?: boolean
}

/**
 * 모임 카드 (B안 .item) — 틀 없이 사진 → [제목 | 1인 비용] → 일시(액션 색) → 호스트·지역 → 좌석 점 + 상태.
 * 제목 링크 하나가 카드 전체를 덮어(stretched link) 사진 어디를 눌러도 상세로 이동.
 * 좌석 점은 옆 "k/N명 확정" 글자와 같은 내용이라 보조기기에서는 숨김.
 * 모바일(560px 미만)은 왼쪽 작은 사진 + 오른쪽 글.
 */
export function MeetingCard({ meeting, hostName, onNavigate, eagerArtwork = false }: MeetingCardProps) {
  const confirmed = meeting.confirmedCount + 1
  const max = meeting.maxParticipants
  const remaining = Math.max(0, max - confirmed)
  const status = STATUS_BADGE[meeting.status === 'OPEN' && remaining === 0 ? 'FULL' : meeting.status]
  const cost = meeting.estimatedCost
  const hostLine = [hostName ? `호스트 ${hostName}` : null, regionOf(meeting.location), meeting.menuName?.trim() || meeting.menuCategory]
    .filter(Boolean)
    .join(' · ')

  return (
    <Card as="li" tone="plain" padding="none" className={`${styles.card} ${styles.interactiveCard}`}>
      <MeetingArtwork meeting={meeting} className={styles.art} loading={eagerArtwork ? 'eager' : 'lazy'} />
      <div className={styles.head}>
        <h3 className={styles.title}>
          <Link to={`/meetings/${meeting.id}`} className={styles.link} onClick={onNavigate}>
            {meeting.title}
            <span className="visually-hidden"> 상세 보기</span>
          </Link>
        </h3>
        <p className={`${styles.price} tabularNums`}>
          {cost == null ? (
            '비용 미정'
          ) : (
            <>
              <span className={styles.priceUnit}>1인</span>
              <span className="visually-hidden"> 예상 비용 </span>
              {' '}{cost.toLocaleString('ko-KR')}원
            </>
          )}
        </p>
      </div>
      <p className={`${styles.when} tabularNums`}>{formatMeetAt(meeting.meetAt)}</p>
      <p className={styles.host}>{hostLine}</p>
      <div className={styles.footer}>
        <span aria-hidden="true" className={styles.seats}>
          <SeatDots total={max} taken={confirmed} />
        </span>
        <p className={`${styles.count} tabularNums`}>
          {confirmed}/{max}명 확정
        </p>
        {meeting.status === 'OPEN' && remaining > 0 && (
          <span className={`${styles.remaining} tabularNums`}>{remaining}자리 남음</span>
        )}
        <Badge variant={status.variant} className={styles.status}>
          {status.label}
        </Badge>
        <ChevronRight size={16} aria-hidden="true" className={styles.arrow} />
      </div>
    </Card>
  )
}

/** 로딩 카드 — 실제 카드와 같은 격자·같은 4:3 사진 틀 */
export function MeetingCardSkeleton() {
  return (
    <Card as="li" tone="plain" padding="none" className={`${styles.card} ${styles.skeletonCard}`}>
      <div className={`${styles.art} ${styles.skeletonArt}`}>
        <Skeleton shape="rect" width="100%" height="100%" />
      </div>
      <div className={styles.head}>
        <Skeleton width="70%" height={22} />
      </div>
      <div className={styles.when}>
        <Skeleton width="45%" />
      </div>
      <div className={styles.host}>
        <Skeleton width="60%" />
      </div>
      <div className={styles.footer}>
        <Skeleton width="72%" height={22} />
      </div>
    </Card>
  )
}
