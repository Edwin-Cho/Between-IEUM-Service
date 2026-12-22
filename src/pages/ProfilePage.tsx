import { useNavigate, useSearchParams } from 'react-router-dom'
import { Card, Skeleton } from '../components/ui'
import { dataSourceMode } from '../services'
import { AuthTabs } from '../features/auth/AuthTabs'
import { DemoPanel } from '../features/auth/DemoPanel'
import { ProfileEditor } from '../features/auth/ProfileEditor'
import { RedirectNotice } from '../features/auth/RedirectNotice'
import { TrustPromiseCard } from '../features/auth/TrustPromiseCard'
import { getSafeRedirect } from '../features/auth/safeRedirect'
import { useCurrentUser } from '../features/auth/useCurrentUser'
import styles from '../features/auth/ProfilePage.module.css'

export default function ProfilePage() {
  const { user, loading } = useCurrentUser()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const redirectTarget = getSafeRedirect(searchParams.get('redirect'))

  const handleAuthenticated = () => {
    if (redirectTarget) navigate(redirectTarget, { replace: true })
  }

  if (!loading && user) return <ProfileEditor key={user.id} user={user} />

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>프로필</h1>
        <p className={styles.subtitle}>
          {dataSourceMode === 'mock'
            ? '체험 계정으로 시작하고 나에게 맞는 식사 모임을 찾아보세요.'
            : '로그인하고 나에게 맞는 식사 모임을 찾아보세요.'}
        </p>
      </header>

      {loading ? (
        <Card padding="lg" className={styles.loadingCard} aria-busy="true">
          <span className="visually-hidden">로그인 상태를 확인하는 중</span>
          <div className={styles.loadingStack}>
            <Skeleton width="50%" />
            <Skeleton shape="rect" height={44} />
            <Skeleton shape="rect" height={44} />
            <Skeleton shape="rect" height={44} />
          </div>
        </Card>
      ) : (
        <>
          {redirectTarget && <RedirectNotice target={redirectTarget} />}
          <div className={styles.authGrid}>
            {dataSourceMode === 'mock' ? (
              <DemoPanel onAuthenticated={handleAuthenticated} />
            ) : (
              <AuthTabs onAuthenticated={handleAuthenticated} />
            )}
            <div className={styles.authSide}>
              <TrustPromiseCard />
            </div>
          </div>
        </>
      )}
    </div>
  )
}
