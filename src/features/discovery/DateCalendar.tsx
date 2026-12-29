import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Modal } from '../../components/ui'
import { WEEKDAYS, dayOfWeek, fullDayLabel, monthLabel, monthSlots, stepDay, stepMonth } from './calendarModel'
import styles from './DateCalendar.module.css'

interface Props { value: string; today: string; onChange: (value: string) => void }

function Picker({ value, today, onChange, onClose }: Props & { onClose: () => void }) {
  const [cursor, setCursor] = useState(value || today)
  const active = useRef<HTMLButtonElement>(null)
  const focusDay = useRef(false)
  useLayoutEffect(() => {
    if (focusDay.current) { active.current?.focus({ preventScroll: true }); focusDay.current = false }
  }, [cursor])
  const select = (day: string) => { onChange(day); onClose() }
  const move = (event: KeyboardEvent, day: string) => {
    const weekday = dayOfWeek(day)
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }
    const next = event.key === 'PageUp' || event.key === 'PageDown'
      ? stepMonth(day, (event.key === 'PageUp' ? -1 : 1) * (event.shiftKey ? 12 : 1))
      : Object.hasOwn(offsets, event.key) ? stepDay(day, offsets[event.key]) : null
    if (!next) return
    event.preventDefault()
    if (next !== day) { focusDay.current = true; setCursor(next) }
  }
  return <Modal open onClose={onClose} title="모임 날짜 선택" initialFocusRef={active}>
    <div className={styles.heading}>
      <button type="button" aria-label="이전 달" disabled={cursor.startsWith('1000-01')} onClick={() => setCursor(stepMonth(cursor, -1))}><ChevronLeft size={19} /></button>
      <strong aria-live="polite">{monthLabel(cursor)}</strong>
      <button type="button" aria-label="다음 달" disabled={cursor.startsWith('9999-12')} onClick={() => setCursor(stepMonth(cursor, 1))}><ChevronRight size={19} /></button>
    </div>
    <p className="visually-hidden">방향키로 날짜를, Page Up과 Page Down으로 달을 이동하세요. Enter로 선택하고 Escape로 닫을 수 있어요.</p>
    <div className={styles.weekdays} aria-hidden="true">{WEEKDAYS.map((week) => <span key={week}>{week}</span>)}</div>
    <div className={styles.days} role="group" aria-label={monthLabel(cursor) + ' 날짜'} key={cursor.slice(0,7)}>
      {monthSlots(cursor).map((day, index) => day ? <button key={day} type="button" ref={cursor === day ? active : undefined}
        aria-pressed={value === day} aria-current={today === day ? 'date' : undefined}
        aria-label={fullDayLabel(day)} tabIndex={cursor === day ? 0 : -1}
        onKeyDown={(event) => move(event, day)} onClick={() => select(day)}>{Number(day.slice(-2))}</button> : <span key={'pad-' + index} />)}
    </div>
    <div className={styles.actions}>
      <button type="button" onClick={() => select('')}>모든 날짜</button>
      <button type="button" onClick={() => select(today)}>오늘 선택</button>
    </div>
  </Modal>
}

export function DateCalendar(props: Props) {
  const [open, setOpen] = useState(false)
  const text = props.value ? fullDayLabel(props.value) : '모든 날짜'
  return <div className={styles.field}>
    <span aria-hidden="true" className={styles.label}>날짜</span>
    <button type="button" className={styles.trigger} aria-haspopup="dialog" aria-expanded={open}
      aria-label={'날짜 선택: ' + text} data-active={Boolean(props.value)} onClick={() => setOpen(true)}>
      <CalendarDays size={16} aria-hidden="true" />
      <span>{props.value ? Number(props.value.slice(5,7)) + '월 ' + Number(props.value.slice(-2)) + '일' : text}</span>
    </button>
    {open && <Picker {...props} onClose={() => setOpen(false)} />}
  </div>
}
