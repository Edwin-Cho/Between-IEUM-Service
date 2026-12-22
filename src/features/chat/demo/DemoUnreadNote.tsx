import { SHOW_DEMO_DATA } from '.'
import styles from './DemoUnreadNote.module.css'

/** 대화방 목록 카드 머리의 흐린 표시 — 안 읽은 메시지 숫자가 예시 값임을 알림 */
export function DemoUnreadNote() {
  if (!SHOW_DEMO_DATA) return null
  return <span className={styles.note}>안 읽음 수 · 예시 데이터</span>
}
