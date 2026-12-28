import { useId, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Badge, type BadgeVariant } from '../../components/ui'
import type { Meeting } from '../../types/domain'
import { dayKey, formatTime, regionOf } from './format'
import styles from './MeetingCalendar.module.css'

export interface CalendarMeeting {
  meeting: Meeting
  badge: { label: string; variant: BadgeVariant }
}

interface MeetingCalendarProps {
  meetings: CalendarMeeting[]
  /** 오늘·다가오는 일정의 기준 시각 */
  now: number
  onOpen: (meetingId: string) => void
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
const AGENDA_LIMIT = 5

/** 달력 칸 — 앞쪽 빈칸(null) + 1일~말일, 7칸 단위로 끊음 */
function monthWeeks(year: number, month: number): (number | null)[][] {
  const lead = new Date(year, month, 1).getDay()
  const days = new Date(year, month + 1, 0).getDate()
  const cells: (number | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7 !== 0) cells.push(null)
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7))
}

/** 이번 달 모임 일정 — 달력(내 모임이 있는 날 점) + 다가오는 일정 목록(누르면 그 대화방) */
export function MeetingCalendar({ meetings, now, onOpen }: MeetingCalendarProps) {
  const headingId = useId()
  const today = new Date(now)
  const [cursor, setCursor] = useState(() => ({ year: today.getFullYear(), month: today.getMonth() }))
  const todayKey = dayKey(today.toISOString())

  // 날짜(YYYY-MM-DD)별 모임 수
  const perDay = new Map<string, number>()
  meetings.forEach(({ meeting }) => {
    const key = dayKey(meeting.meetAt)
    perDay.set(key, (perDay.get(key) ?? 0) + 1)
  })

  const upcoming = meetings
    .filter(({ meeting }) => Date.parse(meeting.meetAt) >= now)
    .sort((a, b) => Date.parse(a.meeting.meetAt) - Date.parse(b.meeting.meetAt))
    .slice(0, AGENDA_LIMIT)

  const move = (delta: number) =>
    setCursor(({ year, month }) => {
      const next = new Date(year, month + delta, 1)
      return { year: next.getFullYear(), month: next.getMonth() }
    })

  const pad = (n: number) => String(n).padStart(2, '0')
  const monthLabel = `${cursor.year}년 ${cursor.month + 1}월`

  return (
    <section aria-labelledby={headingId} className={styles.calendar}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          이번 달 모임 일정
        </h2>
        <div className={styles.nav}>
          <button type="button" className={styles.navButton} aria-label="이전 달" onClick={() => move(-1)}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <span className={styles.month} aria-live="polite">
            {monthLabel}
          </span>
          <button type="button" className={styles.navButton} aria-label="다음 달" onClick={() => move(1)}>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      <table className={styles.grid}>
        <caption className="visually-hidden">{monthLabel} 달력 — 점이 있는 날은 내 모임이 있는 날</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col" className={styles.weekday}>
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(cursor.year, cursor.month).map((week, w) => (
            <tr key={w}>
              {week.map((day, d) => {
                if (day === null) return <td key={d} />
                const key = `${cursor.year}-${pad(cursor.month + 1)}-${pad(day)}`
                const count = perDay.get(key) ?? 0
                const isToday = key === todayKey
                const className = [styles.day, isToday ? styles.today : '', count > 0 ? styles.has : '']
                  .filter(Boolean)
                  .join(' ')
                return (
                  <td key={d} className={className} aria-current={isToday ? 'date' : undefined}>
                    <span className={styles.num}>{day}</span>
                    {count > 0 && (
                      <>
                        <span className={styles.dot} aria-hidden="true" />
                        <span className="visually-hidden">, 모임 {count}개</span>
                      </>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className={styles.subheading}>다가오는 일정</h3>
      {upcoming.length === 0 ? (
        <p className={styles.empty}>다가오는 모임이 없어요.</p>
      ) : (
        <ul className={styles.agenda}>
          {upcoming.map(({ meeting, badge }) => {
            const date = new Date(meeting.meetAt)
            return (
              <li key={meeting.id}>
                <button type="button" className={styles.agendaItem} onClick={() => onOpen(meeting.id)}>
                  <time dateTime={meeting.meetAt} className={styles.agendaDay}>
                    {date.getMonth() + 1}.{date.getDate()}
                    <span className={styles.agendaWeekday}>{WEEKDAYS[date.getDay()]}</span>
                  </time>
                  <span className={styles.agendaBody}>
                    <span className={styles.agendaTitle}>{meeting.title}</span>
                    <span className={styles.agendaMeta}>
                      {formatTime(meeting.meetAt)} · {regionOf(meeting.location)}
                    </span>
                  </span>
                  <Badge variant={badge.variant} className={styles.agendaBadge}>
                    {badge.label}
                  </Badge>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
