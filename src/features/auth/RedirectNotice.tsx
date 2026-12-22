import { useEffect, useState } from 'react'
import { repositories } from '../../services'
import styles from './auth.module.css'

/** 내부 경로가 모임 상세(/meetings/:id)인지 판별해 모임 ID를 추출합니다. */
function extractMeetingId(target: string): string | null {
  const pathname = new URL(target, window.location.origin).pathname
  const match = /^\/meetings\/([^/]+)\/?$/.exec(pathname)
  if (!match || match[1] === 'new') return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

/** 로그인 완료 후 복귀할 화면을 미리 안내하는 배너 */
export function RedirectNotice({ target }: { target: string }) {
  const meetingId = extractMeetingId(target)
  const [meetingInfo, setMeetingInfo] = useState<{ id: string; title: string } | null>(null)

  useEffect(() => {
    if (!meetingId) return
    let active = true
    repositories.meetings
      .getById(meetingId)
      .then((meeting) => {
        if (active && meeting) setMeetingInfo({ id: meetingId, title: meeting.title })
      })
      .catch(() => {
        // 모임 제목 조회에 실패해도 기본 안내 문구는 유지
      })
    return () => {
      active = false
    }
  }, [meetingId])

  const meetingTitle = meetingInfo && meetingInfo.id === meetingId ? meetingInfo.title : ''

  return (
    <div className={styles.redirectNotice}>
      <p className={styles.redirectText}>
        {meetingId ? '로그인하면 보던 모임으로 바로 이동해요.' : '로그인하면 이전 화면으로 바로 돌아가요.'}
      </p>
      {meetingTitle && <p className={styles.redirectTitle}>{meetingTitle}</p>}
    </div>
  )
}
