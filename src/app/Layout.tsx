import { useEffect, useRef, useState } from 'react'
import { ChartColumn, Compass, MessageCircle, Plus, User } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ButtonLink, ToastProvider } from '../components/ui'
import { repositories } from '../services'
import styles from './Layout.module.css'

const NAV_ITEMS = [
  { to: '/', label: '모임 탐색', end: true, icon: Compass },
  { to: '/matches', label: '내 모임', end: false, icon: MessageCircle },
  { to: '/insights', label: '인사이트', end: false, icon: ChartColumn },
  { to: '/profile', label: '프로필', end: false, icon: User },
] as const

/** 화면 키보드가 열려 보이는 높이가 이만큼 줄면 "키보드 열림"으로 봅니다 */
const KEYBOARD_THRESHOLD = 150

/**
 * 모바일 화면 키보드가 열려 있고 편집 칸에 포커스가 있을 때만 true.
 * 그동안 하단 탭 바를 접고 --bottom-inset 을 0 으로 맞춥니다(물리 키보드 Tab 이동에는 영향 없음).
 */
function useOnScreenKeyboard() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement

    const update = () => {
      const el = document.activeElement
      const editing = el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable="true"]')
      const shrunk = window.innerHeight - vv.height > KEYBOARD_THRESHOLD
      const next = editing && shrunk
      setOpen(next)
      if (next) root.style.setProperty('--bottom-inset', '0px')
      else root.style.removeProperty('--bottom-inset')
    }
    // focusout 직후에는 activeElement 가 아직 바뀌지 않았으므로 한 틱 뒤에 확인
    const deferUpdate = () => window.setTimeout(update, 0)

    vv.addEventListener('resize', update)
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', deferUpdate)
    return () => {
      vv.removeEventListener('resize', update)
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', deferUpdate)
      root.style.removeProperty('--bottom-inset')
    }
  }, [])

  return open
}

const FOOTER_LINKS = [
  { to: '/', label: '모임 탐색' },
  { to: '/meetings/new', label: '모임 만들기' },
  { to: '/matches', label: '내 모임' },
  { to: '/insights', label: '인사이트' },
  { to: '/profile', label: '프로필' },
] as const

/**
 * 공통 레이아웃 (팀원 A 소유)
 * - 첫 포커스: 본문 건너뛰기 링크
 * - 768px+ 한 줄 헤더 + 로고 옆 글자 내비 / 모바일 한 줄 헤더 + 하단 탭 바(같은 <nav>)
 * - 헤더·탭 바는 단색 크림 + 헤어라인 (header 에 backdrop-filter 를 걸면 fixed 탭 바가 헤더 안에 갇히므로 쓰지 않음)
 * - 라우트가 바뀌면 본문(#main-content)으로 포커스 이동 + page_view 기록
 * - <Outlet /> 을 ToastProvider 로 감싸 모든 페이지에서 useToast() 사용 가능
 */
function routeTitle(pathname: string): string {
  if (pathname === '/') return 'IEUM. — 모임 탐색'
  if (pathname === '/meetings/new') return 'IEUM. — 모임 만들기'
  if (pathname.startsWith('/meetings/')) return 'IEUM. — 모임 상세'
  if (pathname === '/matches') return 'IEUM. — 내 모임'
  if (pathname === '/insights') return 'IEUM. — 운영 인사이트'
  if (pathname === '/profile') return 'IEUM. — 프로필'
  return 'IEUM. — 혼자보다 함께, 자연스럽게.'
}

export function Layout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const lastTrackedPath = useRef<string | null>(null)
  const keyboardOpen = useOnScreenKeyboard()

  useEffect(() => {
    document.title = routeTitle(pathname)
    // StrictMode 에서 effect 가 두 번 돌아도 같은 경로는 한 번만 처리
    if (lastTrackedPath.current === pathname) return
    const isFirstLoad = lastTrackedPath.current === null
    lastTrackedPath.current = pathname

    void repositories.analytics.track('page_view', { path: pathname, referrer: document.referrer || null })
    if (!isFirstLoad) {
      window.scrollTo(0, 0)
      mainRef.current?.focus()
    }
  }, [pathname])

  return (
    <div className={styles.shell} data-keyboard={keyboardOpen ? 'open' : undefined}>
      <a href="#main-content" className={styles.skipLink}>
        본문으로 건너뛰기
      </a>

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand} aria-label="IEUM. 모임 탐색으로 이동">
            IEUM<span className={styles.brandDot}>.</span>
          </Link>

          <nav className={styles.nav} aria-label="주요 메뉴">
            <ul className={styles.navList}>
              {NAV_ITEMS.map(({ to, label, end, icon: Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) => (isActive ? `${styles.navLink} ${styles.active}` : styles.navLink)}
                  >
                    <Icon size={20} aria-hidden="true" className={styles.navIcon} />
                    <span className={styles.navLabel}>{label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <ButtonLink
            to="/meetings/new"
            variant="secondary"
            size="sm"
            className={styles.createButton}
            icon={<Plus size={18} aria-hidden="true" />}
          >
            모임 만들기
          </ButtonLink>
        </div>
      </header>

      <ToastProvider>
        <main id="main-content" ref={mainRef} tabIndex={-1} className={styles.main}>
          <Outlet />
        </main>
      </ToastProvider>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <p className={styles.footerLogo}>
              IEUM<span className={styles.brandDot}>.</span>
            </p>
            <p className={styles.footerSlogan}>혼자보다 함께, 자연스럽게. · Connected by Purpose.</p>
            <p className={styles.footerPhilosophy}>식사는 시작이고, 연결은 가치다.</p>
          </div>

          <nav className={styles.footerNav} aria-label="바닥글 메뉴">
            <ul className={styles.footerLinks}>
              {FOOTER_LINKS.map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className={styles.footerLink}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <p className={styles.copyright}>© 2026 Team Between</p>
        </div>
      </footer>
    </div>
  )
}
