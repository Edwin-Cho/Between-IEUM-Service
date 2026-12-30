import { useMemo, useState } from 'react'
import { Badge, Button, Card } from '../../components/ui'
import { createDemoPromotionCases, filterDemoPromotionCases, type DemoPromotionCase } from '../../mocks/demoPromotionCases'
import type { PromotionFilter, PromotionBenefitType } from '../../types/domain'
import styles from './DemoPromotionGallery.module.css'

const PAGE_SIZE = 12
const LABELS: Record<PromotionBenefitType, string> = {
  DISCOUNT: '할인율', FREEBIE: '무료 메뉴/음료', GROUP_SET: '단체 특전',
}

function ExampleCard({ item }: { item: DemoPromotionCase }) {
  return (
    <Card as="li" padding="md" className={styles.card}>
      <div className={styles.art}>
        <img src={item.menuPhotoUrl} alt={item.menuName + ' · AI 예시 사진'} width={1200} height={900}
          loading="lazy" decoding="async" />
        <span>AI 예시 사진</span>
      </div>
      <div className={styles.copy}>
        <div className={styles.badges}><Badge variant="demo">가상 혜택</Badge><Badge variant="neutral">{item.menuCategory}</Badge></div>
        <h3>{item.benefitTitle}</h3>
        <p className={styles.store}>{item.restaurantName}</p>
        <p>{item.region}</p>
        <p className={styles.menu}>{item.menuName}</p>
        <div className={styles.badges}><Badge variant="neutral">{LABELS[item.benefitType]}</Badge><Badge variant="pending">{item.minParticipants}인 이상</Badge></div>
        <p>예시 유효기간: {item.validUntil.replace(/-/g, '.')}까지</p>
        <details>
          <summary>예시 혜택 조건</summary>
          <p>{item.benefitDetail}</p>
        </details>
        <span className={styles.notice}>실제 사용·예약 불가</span>
      </div>
    </Card>
  )
}

function ExampleList({ cases }: { cases: DemoPromotionCase[] }) {
  const [limit, setLimit] = useState(PAGE_SIZE)
  const shown = cases.slice(0, limit)
  return <>
    <p className={styles.count} role="status">조건에 맞는 예시 {cases.length}건 · {shown.length}건 표시</p>
    {shown.length ? <ul className={styles.grid} aria-label="가상 식당 홍보 예시 목록">
      {shown.map(item => <ExampleCard key={item.id} item={item} />)}
    </ul> : <p className={styles.empty}>조건에 맞는 예시가 없어요. 검색어나 필터를 변경해 보세요.</p>}
    {shown.length < cases.length && <div className={styles.more}>
      <Button variant="secondary" onClick={() => setLimit(n => n + PAGE_SIZE)}>홍보 예시 더 보기 ({cases.length - shown.length}건 남음)</Button>
    </div>}
  </>
}

/** Visually adjacent to real registrations, but never mixed into their count or actions. */
export function DemoPromotionGallery({ filter, initialExpanded }: { filter: PromotionFilter; initialExpanded: boolean }) {
  const [expanded, setExpanded] = useState(initialExpanded)
  const [cases] = useState(() => createDemoPromotionCases())
  const matches = useMemo(() => filterDemoPromotionCases(cases, filter), [cases, filter])
  return (
    <section className={styles.section} aria-labelledby="demo-promotions-title" data-demo-promotions="true">
      <div className={styles.header}>
        <div>
          <h2 id="demo-promotions-title">식당 홍보 예시 {cases.length}건</h2>
          <p>발표·서비스 화면 확인용 가상 데이터예요. 실제 식당, 제휴·할인 또는 예약 정보가 아니며 혜택을 사용할 수 없어요.</p>
        </div>
        <Button variant="secondary" size="sm" aria-expanded={expanded} aria-controls="demo-promotions-content"
          onClick={() => setExpanded(v => !v)}>{expanded ? '홍보 예시 접기' : '홍보 예시 펼치기'}</Button>
      </div>
      <div id="demo-promotions-content" hidden={!expanded}>
        {expanded && <ExampleList key={JSON.stringify(filter)} cases={matches} />}
      </div>
    </section>
  )
}