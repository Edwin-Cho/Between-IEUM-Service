import { BrandStory, HowItWorks } from '../features/discovery/BrandStory'
import { StoryPhotos } from '../features/discovery/StoryPhotos'
import { ButtonLink } from '../components/ui'
import { dataSourceMode } from '../services'
import styles from '../features/discovery/GuidePage.module.css'

/** The home page focuses on actual meetups; original brand and guide remain available here. */
export default function GuidePage() {
  return <div className={styles.page}>
    <header className={styles.header}>
      <h1>이음 이용 안내</h1>
      <p>모임에 참여하는 방법과 이음이 추구하는 만남을 소개해요.</p>
      <ButtonLink to="/" variant="secondary">모임 둘러보기</ButtonLink>
    </header>
    <HowItWorks />
    <BrandStory />
    {dataSourceMode === 'mock' && <StoryPhotos />}
  </div>
}
