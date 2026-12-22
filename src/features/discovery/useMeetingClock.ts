import { useEffect, useState } from 'react'
import type { Meeting } from '../../types/domain'

/** 상세는 시작 시각, 피드는 가장 가까운 시작 시각 또는 자정에만 갱신합니다. */
export function useMeetingClock(source: number | readonly Meeting[]) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let next = typeof source === 'number' ? source : new Date(now).setHours(24, 0, 0, 0)
    if (typeof source !== 'number') {
      for (const meeting of source) {
        const start = Date.parse(meeting.meetAt)
        if (start > now && start < next) next = start
      }
    }

    const sync = () => setNow(Date.now())
    // 긴 예약의 타이머 오버플로와 백그라운드 탭의 타이머 지연을 방지합니다.
    const timer = Number.isFinite(next) && next > now ? window.setTimeout(sync, Math.min(next - Date.now(), 2_147_483_647)) : undefined
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('focus', sync)
    }
  }, [source, now])

  return now
}
