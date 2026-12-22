import { useId } from 'react'
import { Card } from '../../components/ui'
import styles from './meetings.module.css'

const BASIC_RULE = '약속 일시는 현재 시각 이후로, 최대 인원은 호스트 포함 2명 이상으로 설정해 주세요.'
const WRITING_TIPS = [
  '개인 연락처 대신 정확한 만날 장소와 메뉴·정산 방식을 소개에 적어 주세요.',
  '일정이 바뀌어 참석이 어렵다면 모임 시작 전에 미리 안내해 주세요.',
]
const SAFETY_NOTE = '공개된 식당에서 만나고, 비용은 각자 1/N 정산 및 호스트 승인 방식으로 운영돼요.'

/** 모집글 작성 안내 영역 (데스크톱: 우측 카드 / 모바일·태블릿: 폼 하단 인라인) */
export function CreateGuide({ variant = 'card' }: { variant?: 'card' | 'inline' }) {
  const titleId = useId()

  if (variant === 'inline') {
    return (
      <section className={styles.inlineGuide} aria-labelledby={titleId}>
        <h3 id={titleId} className={styles.groupTitle}>
          모집 전 확인해요
        </h3>
        <ul className={styles.inlineGuideList}>
          <li>{BASIC_RULE}</li>
          <li>{SAFETY_NOTE}</li>
        </ul>
      </section>
    )
  }

  return (
    <Card as="section" padding="lg" className={styles.guideCard} aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.cardTitle}>
        모집 전 확인해요
      </h2>
      <p className={styles.guideText}>{BASIC_RULE}</p>
      <ul className={styles.guideTips}>
        {WRITING_TIPS.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      <p className={styles.guideNote}>{SAFETY_NOTE}</p>
    </Card>
  )
}
