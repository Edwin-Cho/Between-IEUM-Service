import { useState } from 'react'
import { useToast } from '../../../components/ui'
import { DONE_STATUS, OPS_RECORDS, SHOW_DEMO_DATA, type OpsRecord } from '.'

export interface DemoOps {
  records: OpsRecord[]
  openCount: number
  processAll: () => void
}

/** 처리할 운영 기록 (예시) — 이 화면 안에서만 바뀌는 상태. 끄면 null */
export function useDemoOps(): DemoOps | null {
  const [records, setRecords] = useState(OPS_RECORDS)
  const toast = useToast()
  if (!SHOW_DEMO_DATA) return null

  const openCount = records.filter((record) => record.open).length
  const processAll = () => {
    if (openCount === 0) return
    setRecords((prev) =>
      prev.map((record) => (record.open ? { ...record, open: false, status: DONE_STATUS[record.type] } : record)),
    )
    toast.show({ message: `운영 기록 ${openCount}건을 처리했어요 (예시 데이터)`, tone: 'success' })
  }
  return { records, openCount, processAll }
}
