import { BrandArtwork } from '../../components/ui'
import styles from './BrandStory.module.css'

const STEPS = [
  { title: '조건 탐색', text: '메뉴·지역·날짜로 원하는 모임을 찾아요.' },
  { title: '참여 신청', text: '마음에 드는 모임에 바로 신청해요.' },
  { title: '호스트 승인', text: '호스트가 확인하면 참여가 확정돼요.' },
  { title: '채팅·함께 식사', text: '채팅으로 인사하고 약속한 식당에서 만나요.' },
]

const VALUES: { name: string; text: string }[] = [
  { name: '연결', text: '같은 메뉴를 원하는 사람과 자연스럽게 이어져요.' },
  { name: '편의성', text: '조건만 고르면 모임 탐색부터 신청까지 한 번에 할 수 있어요.' },
  { name: '자율성', text: '참여도 취소도 내가 정해요. 부담 없는 1회성 만남이에요.' },
  { name: '신뢰', text: '호스트 승인과 공개된 식당에서의 만남으로 안심할 수 있어요.' },
]

/** B안 "이용 방법" — 위 선 + 번호 · 제목 · 설명의 4단계 (모바일 세로, 768px+ 가로 4열) */
export function HowItWorks() {
  return (
    <section className={styles.section} aria-labelledby="how-title">
      <div className={styles.intro}>
        <h2 id="how-title" className={styles.title}>
          이용 방법
        </h2>
        <p className={styles.lead}>신청부터 약속까지 네 단계로 진행돼요.</p>
      </div>
      <ol className={styles.steps}>
        {STEPS.map((step, i) => (
          <li key={step.title} className={styles.step}>
            <h3 className={styles.stepTitle}>
              <span className={`${styles.stepNo} tabularNums`}>{i + 1}</span>
              {step.title}
            </h3>
            <p className={styles.stepText}>{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** B안 "IEUM. 이야기" — 왼쪽 소개 + 헤어라인 목록, 오른쪽 마스코트 그림 (900px 미만은 세로) */
export function BrandStory() {
  return (
    <section className={`${styles.section} ${styles.story}`} aria-labelledby="story-title">
      <div className={styles.storyText}>
        <div className={styles.intro}>
          <h2 id="story-title" className={styles.title}>
            IEUM. 이야기
          </h2>
          <p className={styles.lead}>
            먹고 싶은 건 2인분인데 나는 1인일 때가 있어요. IEUM은 같은 목적을 가진 사람을 이어 줘요.
          </p>
        </div>
        <ul className={styles.values}>
          {VALUES.map(({ name, text }) => (
            <li key={name} className={styles.value}>
              <strong className={styles.valueName}>{name}</strong>
              <span className={styles.valueText}>{text}</span>
            </li>
          ))}
        </ul>
        <p className={styles.next}>식사를 시작으로 카페 · 여행 · 운동 · 취미로 넓혀 갈 예정이에요.</p>
      </div>
      <BrandArtwork variant="welcome" className={styles.storyArt} />
    </section>
  )
}
