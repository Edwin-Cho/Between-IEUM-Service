/**
 * 팀 과제 시연용 더미 데이터 — 실제 이용 기록이 아님.
 * Mock 모드에서만 표시하고 실제 데이터 모드에서는 항상 숨깁니다.
 *   (표시 줄 찾기: git grep -n DEMO-DUMMY)
 *
 * 담긴 것: 시간대별 참여 신청(09~20시), 처리할 운영 기록 6건, "오늘 마감 일괄 처리" 버튼.
 * 집계 원천(시간대별 이벤트, 신고·노쇼·문의 테이블)이 아직 없어 시안 숫자를 그대로 씀.
 */
import { dataSourceMode } from '../../../services'

// 실데이터 및 연결 설정 오류 화면에는 예시 데이터를 섞지 않습니다.
export const SHOW_DEMO_DATA = dataSourceMode === 'mock'

/** 시간대별 참여 신청 (건) — 09시부터 1시간 단위 */
export const HOURLY_JOINS: { hour: number; count: number }[] = [
  { hour: 9, count: 42 },
  { hour: 10, count: 78 },
  { hour: 11, count: 136 },
  { hour: 12, count: 191 },
  { hour: 13, count: 164 },
  { hour: 14, count: 122 },
  { hour: 15, count: 108 },
  { hour: 16, count: 133 },
  { hour: 17, count: 158 },
  { hour: 18, count: 121 },
  { hour: 19, count: 86 },
  { hour: 20, count: 54 },
]

export type OpsType = '신고' | '노쇼' | '문의' | '차단'

export interface OpsRecord {
  id: string
  time: string
  type: OpsType
  target: string
  status: string
  /** 아직 처리할 일이 남은 기록 — 일괄 처리 대상 */
  open: boolean
}

export const OPS_RECORDS: OpsRecord[] = [
  { id: 'ops-1', time: '09:12', type: '신고', target: '게시글 욕설 2건', status: '검토 중', open: true },
  { id: 'ops-2', time: '09:40', type: '노쇼', target: '마포 한식 모임 3명', status: '차감 완료', open: false },
  { id: 'ops-3', time: '10:05', type: '신고', target: '사진 도용 의심 1건', status: '검토 중', open: true },
  { id: 'ops-4', time: '10:31', type: '문의', target: '정원 수정 요청 4건', status: '대기', open: true },
  { id: 'ops-5', time: '11:02', type: '노쇼', target: '관악 고깃집 1명', status: '경고 발송', open: false },
  { id: 'ops-6', time: '11:26', type: '차단', target: '반복 신고 계정 2건', status: '차단 완료', open: false },
]

/** 일괄 처리 후 상태 글자 */
export const DONE_STATUS: Record<OpsType, string> = {
  신고: '검토 완료',
  노쇼: '차감 완료',
  문의: '답변 완료',
  차단: '차단 완료',
}

