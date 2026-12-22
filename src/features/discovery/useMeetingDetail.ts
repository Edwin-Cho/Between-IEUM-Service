import { useCallback, useEffect, useState } from 'react'
import { repositories } from '../../services'
import type { Meeting, MeetingParticipant, Profile } from '../../types/domain'

export type MeetingDetail =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'notfound' }
  | { status: 'ready'; meeting: Meeting; participants: MeetingParticipant[] | null; host: Profile | null }

async function loadDetail(id: string): Promise<MeetingDetail> {
  try {
    const meeting = await repositories.meetings.getById(id)
    if (!meeting) return { status: 'notfound' }
    const [participants, host] = await Promise.all([
      // 비로그인 등으로 참여자 조회가 막혀도 상세는 보여 줌
      repositories.meetings.listParticipants(id).catch(() => null),
      repositories.auth.getProfile(meeting.hostId).catch(() => null),
    ])
    return { status: 'ready', meeting, participants, host }
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : '모임을 불러오지 못했어요.' }
  }
}

/**
 * 모임 상세 + 참여자 + 호스트 프로필.
 * reload() 는 기존 화면을 유지한 채 다시 조회하고, id 가 바뀌면 로딩 상태부터 시작합니다.
 */
export function useMeetingDetail(id: string): { detail: MeetingDetail; refreshing: boolean; reload: () => void } {
  const [token, setToken] = useState(0)
  const [loaded, setLoaded] = useState<{ id: string; token: number; detail: MeetingDetail } | null>(null)

  useEffect(() => {
    let active = true
    void loadDetail(id).then((detail) => {
      if (active) setLoaded({ id, token, detail })
    })
    return () => {
      active = false
    }
  }, [id, token])

  const reload = useCallback(() => setToken((t) => t + 1), [])
  const detail: MeetingDetail = loaded && loaded.id === id ? loaded.detail : { status: 'loading' }
  return { detail, refreshing: loaded?.token !== token, reload }
}
