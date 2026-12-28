import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { Badge, type BadgeVariant } from '../../components/ui'
import type { Meeting } from '../../types/domain'
import { formatMeetingDateTime, formatShortDateTime, initialOf } from './format'
import styles from './MeetingList.module.css'

export interface MeetingListItem {
  meeting: Meeting
  /** 이미 지난 모임 — 목록 뒤쪽 "지난 모임" 구분선 아래에 놓임 */
  past: boolean
  badge: { label: string; variant: BadgeVariant }
  /** 둘째 줄 — 마지막 메시지 또는 상태 안내 (흐린 글자) */
  preview: string
  /** 안 읽은 메시지 수 — 0 또는 없으면 숫자를 그리지 않음 */
  unread?: number
}

interface MeetingListProps {
  items: MeetingListItem[]
  selectedId: string | null
  onSelect: (meetingId: string) => void
}

/**
 * 대화방 목록 — 첫 글자 원 · 모임명 · 모임 일시 / 마지막 줄 / 상태 배지
 * 선택 버튼과 "상세 보기" 링크는 서로 겹치지 않는 형제 요소
 */
export function MeetingList({ items, selectedId, onSelect }: MeetingListProps) {
  return (
    <ul className={styles.list}>
      {items.map(({ meeting, badge, past, preview, unread = 0 }, index) => {
        const selected = meeting.id === selectedId
        // 지난 모임이 시작되는 자리에 구분선 (목록은 예정 → 지난 순). 화면 읽기 프로그램에는 각 행의 숨김 글로 알림
        const firstPast = past && (index === 0 || !items[index - 1].past)
        return (
          <Fragment key={meeting.id}>
            {firstPast && (
              <li className={styles.divider} aria-hidden="true">
                지난 모임
              </li>
            )}
            <li className={selected ? `${styles.item} ${styles.selected}` : styles.item}>
              <button
                type="button"
                className={styles.select}
                aria-current={selected ? 'true' : undefined}
                onClick={() => onSelect(meeting.id)}
              >
                <span className={styles.face} aria-hidden="true">
                  {initialOf(meeting.title)}
                </span>
                <span className={styles.body}>
                  <span className={styles.top}>
                    <span className={styles.title}>
                      {past && <span className="visually-hidden">지난 모임: </span>}
                      {meeting.title}
                    </span>
                    <time dateTime={meeting.meetAt} className={styles.when}>
                      <span aria-hidden="true">{formatShortDateTime(meeting.meetAt)}</span>
                      <span className="visually-hidden">{formatMeetingDateTime(meeting.meetAt)}</span>
                    </time>
                  </span>
                  <span className={styles.line}>
                    <span className={styles.preview}>{preview}</span>
                    {unread > 0 && (
                      <span className={styles.unread}>
                        <span aria-hidden="true">{unread}</span>
                        <span className="visually-hidden">안 읽은 메시지 {unread}개</span>
                      </span>
                    )}
                  </span>
                  <span className={styles.status}>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </span>
                </span>
              </button>
              <Link to={`/meetings/${meeting.id}`} className={styles.detail}>
                상세 보기<span className="visually-hidden">: {meeting.title}</span>
              </Link>
            </li>
          </Fragment>
        )
      })}
    </ul>
  )
}
