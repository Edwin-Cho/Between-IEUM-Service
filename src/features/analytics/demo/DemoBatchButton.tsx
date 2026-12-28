import { Button } from '../../../components/ui'
import type { DemoOps } from './useDemoOps'

/** 제목 줄 "오늘 마감 일괄 처리" — 남은 운영 기록(예시)을 처리 완료로 바꿈 */
export function DemoBatchButton({ ops }: { ops: DemoOps }) {
  return (
    <Button onClick={ops.processAll} disabled={ops.openCount === 0}>
      오늘 마감 일괄 처리
    </Button>
  )
}
