import { useState } from 'react'
import { BrandArtwork, Button, Card } from '../../components/ui'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'
import { LoginForm } from './LoginForm'
import { errorMessage } from './validation'
import styles from './auth.module.css'

interface DemoPanelProps {
  onAuthenticated: (user: AuthUser) => void
}

/** Mock 모드 비로그인 화면: 원클릭 체험 계정 시작 및 체험 이메일 로그인 제공 */
export function DemoPanel({ onAuthenticated }: DemoPanelProps) {
  const [isStarting, setIsStarting] = useState(false)
  const [errorText, setErrorText] = useState('')

  const handleStartDemo = async () => {
    if (isStarting) return
    setIsStarting(true)
    setErrorText('')
    try {
      const user = await repositories.auth.signInDemo()
      onAuthenticated(user)
    } catch (err) {
      setErrorText(errorMessage(err, '체험 계정으로 시작하지 못했어요. 잠시 후 다시 시도해 주세요.'))
      setIsStarting(false)
    }
  }

  return (
    <Card as="section" padding="lg" aria-labelledby="demo-card-title">
      <BrandArtwork variant="welcome" loading="eager" className={styles.welcomeArt} />
      <h2 id="demo-card-title" className={`${styles.cardTitle} ${styles.demoTitle}`}>
        가입 없이 바로 둘러보기
      </h2>
      <p className={styles.demoText}>
        체험용 데이터로 동작하는 화면이에요. 체험 계정으로 모임 등록·신청과 채팅 기능을 바로 확인해 볼 수 있어요.
      </p>
      {errorText && (
        <p role="alert" className={`${styles.formError} ${styles.demoError}`}>
          {errorText}
        </p>
      )}
      <Button fullWidth loading={isStarting} loadingText="시작하는 중…" onClick={handleStartDemo}>
        체험 계정으로 시작하기
      </Button>

      <details className={styles.demoLogin}>
        <summary className={styles.demoLoginSummary}>체험용 이메일로 로그인</summary>
        <div className={styles.demoLoginBody}>
          <p className={styles.sideText}>등록된 체험용 계정으로만 로그인할 수 있어요. 신규 가입은 지원하지 않아요.</p>
          <LoginForm onAuthenticated={onAuthenticated} submitVariant="secondary" />
        </div>
      </details>
    </Card>
  )
}
