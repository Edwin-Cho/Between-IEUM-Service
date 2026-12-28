import { ShieldCheck, Store, Wallet } from 'lucide-react'
import { Card } from '../../components/ui'
import styles from './auth.module.css'

const TRUST_RULES = [
  { icon: Store, title: '공개된 식당에서 만나요' },
  { icon: Wallet, title: '비용은 각자 1/N로 정산해요' },
  { icon: ShieldCheck, title: '호스트가 승인한 사람만 참여해요' },
]

/** 비로그인 프로필 화면의 서비스 신뢰 약속 안내 카드 */
export function TrustPromiseCard() {
  return (
    <Card as="section" padding="lg" aria-labelledby="trust-promise-title">
      <h2 id="trust-promise-title" className={styles.sideTitle}>
        IEUM 3대 신뢰 약속
      </h2>
      <ul className={styles.promiseList}>
        {TRUST_RULES.map(({ icon: Icon, title }) => (
          <li key={title} className={styles.promiseItem}>
            <span className={styles.promiseIcon} aria-hidden="true">
              <Icon size={18} />
            </span>
            <p className={styles.promiseTitle}>{title}</p>
          </li>
        ))}
      </ul>
    </Card>
  )
}
