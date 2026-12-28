import { useState } from 'react'
import { BrandArtwork, Card, SegmentedTabs } from '../../components/ui'
import type { AuthUser } from '../../types/domain'
import { LoginForm } from './LoginForm'
import { SignupForm } from './SignupForm'
import styles from './auth.module.css'

type AuthTab = 'login' | 'signup'

const AUTH_TAB_ITEMS: { id: AuthTab; label: string }[] = [
  { id: 'login', label: '로그인' },
  { id: 'signup', label: '회원가입' },
]

interface AuthTabsProps {
  onAuthenticated: (user: AuthUser) => void
}

/** 로그인과 회원가입 탭 전환 카드 (탭 전환 시 입력값 유지) */
export function AuthTabs({ onAuthenticated }: AuthTabsProps) {
  const [activeTab, setActiveTab] = useState<AuthTab>('login')

  return (
    <Card as="section" padding="lg" aria-labelledby="auth-card-title">
      <BrandArtwork variant="welcome" loading="eager" className={styles.welcomeArt} />
      <div className={styles.cardHeader}>
        <div>
          <h2 id="auth-card-title" className={styles.cardTitle}>
            이음 계정
          </h2>
          <p className={styles.cardSubtitle}>이메일로 로그인하거나 새 계정을 만들 수 있어요.</p>
        </div>
      </div>

      <SegmentedTabs
        label="계정 인증 방식"
        items={AUTH_TAB_ITEMS}
        value={activeTab}
        onChange={setActiveTab}
        renderPanel={(tabId) =>
          tabId === 'login' ? (
            <LoginForm onAuthenticated={onAuthenticated} />
          ) : (
            <SignupForm onAuthenticated={onAuthenticated} />
          )
        }
      />
    </Card>
  )
}
