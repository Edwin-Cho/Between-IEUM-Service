import { useId, type CSSProperties } from 'react'
import type { Meeting } from '../../types/domain'
import { openSeatMeetings, type SeatLevel } from './metrics'
import styles from './OpenSeats.module.css'

const LEVEL_LABEL: Record<SeatLevel, string> = { low: '부족', mid: '주의', high: '넉넉' }

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** 정원 남은 모임 — 모집 중인 예정 모임을 가까운 순으로 최대 6개, 남은 자리 비율로 부족·주의·넉넉 */
export function OpenSeats({ meetings, now }: { meetings: Meeting[]; now: number }) {
  const headingId = useId()
  const rows = openSeatMeetings(meetings, now)

  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <h2 id={headingId} className={styles.heading}>
        정원 남은 모임
      </h2>
      {rows.length === 0 ? (
        <p className={styles.empty}>모집 중인 예정 모임이 없어요.</p>
      ) : (
        <ul className={styles.rows}>
          {rows.map(({ meeting, remaining, total, ratio, level }) => (
            <li key={meeting.id} className={`${styles.row} ${styles[level]}`}>
              <span className={styles.name}>
                <span className={styles.title}>{meeting.title}</span>
                <time dateTime={meeting.meetAt} className={styles.when}>
                  {dateFormatter.format(new Date(meeting.meetAt))}
                </time>
              </span>
              <span className={styles.seats}>
                {remaining}석 · 정원 {total}명
              </span>
              <span className={styles.pill}>{LEVEL_LABEL[level]}</span>
              <span
                className={styles.track}
                aria-hidden="true"
                style={{ '--w': `${Math.round(ratio * 100)}%` } as CSSProperties}
              />
            </li>
          ))}
        </ul>
      )}
      <p className={styles.note}>남은 자리 = 정원 − 확정 인원(호스트 포함). 남은 비율 25% 이하 부족, 50% 이하 주의.</p>
    </section>
  )
}
