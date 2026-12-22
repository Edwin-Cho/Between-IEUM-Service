import { useId } from 'react'
import type { OpsRecord } from '.'
import { DemoTag } from './DemoTag'
import styles from './OpsRecords.module.css'

/** 처리할 운영 기록 (예시) — 시간 · 유형 · 대상 · 상태. 처리할 일이 남은 상태는 진하게 */
export function OpsRecords({ records }: { records: OpsRecord[] }) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <div className={styles.head}>
        <h2 id={headingId} className={styles.heading}>
          처리할 운영 기록
        </h2>
        <DemoTag />
      </div>
      <div className={styles.scroll}>
        <table className={styles.table} aria-labelledby={headingId}>
          <thead>
            <tr>
              <th scope="col">시간</th>
              <th scope="col">유형</th>
              <th scope="col">대상</th>
              <th scope="col">상태</th>
            </tr>
          </thead>
          <tbody>
            {records.map((record) => (
              <tr key={record.id}>
                <td className={styles.time}>{record.time}</td>
                <td>{record.type}</td>
                <th scope="row" className={styles.target}>
                  {record.target}
                </th>
                <td className={record.open ? styles.open : styles.done}>{record.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
