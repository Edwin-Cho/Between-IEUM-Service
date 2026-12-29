import { useEffect, useRef, useState } from 'react'
import {
  ChartColumn,
  ChevronDown,
  Compass,
  Headphones,
  MapPin,
  Menu,
  MessageCircle,
  Plus,
  Sparkles,
  Store,
  User,
  X,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ButtonLink, ToastProvider } from '../components/ui'
import { repositories } from '../services'
import styles from './Layout.module.css'

/** 데스크톱(768px+) 상단 헤더 주요 메뉴 */
const DESKTOP_PRIMARY_NAV = [
  { to: '/', label: '모임 탐색', end: true },
  { to: '/restaurants', label: '맛집 탐방', end: false },
  { to: '/recommend', label: '오늘의 메뉴', end: false },
  { to: '/partners', label: '식당 홍보', end: false },
  { to: '/matches', label: '내 모임', end: false },
  { to: '/profile', label: '프로필', end: false },
] as const

/** 데스크톱 '더보기' 드롭다운 항목 */
const DESKTOP_MORE_NAV = [
  { to: '/insights', label: '운영 인사이트', icon: ChartColumn },
  { to: '/support', label: '고객 소통 창구', icon: Headphones },
] as const

/** 모바일(<768px) 하단 고정 탭 바 — 5칸 이하 유지 (4개 직접 + 더보기 시트 1개) */
const MOBILE_TAB_ITEMS = [
  { to: '/', label: '모임 탐색', end: true, icon: Compass },
  { to: '/restaurants', label: '맛집 탐방', end: false, icon: MapPin },
  { to: '/recommend', label: '메뉴 추천', end: false, icon: Sparkles },
  { to: '/matches', label: '내 모임', end: false, icon: MessageCircle },
] as const

/** 모바일 '더보기' 시트 메뉴 */
const MOBILE_MORE_ITEMS = [
  { to: '/partners', label: '식당 홍보', icon: Store },
  { to: '/support', label: '고객 소통 창구', icon: Headphones },
  { to: '/insights', label: '운영 인사이트', icon: ChartColumn },
  { to: '/profile', label: '프로필', icon: User },
] as const

/** 화면 키보드가 열려 보이는 높이가 이만큼 줄면 "키보드 열림"으로 봅니다 */
const KEYBOARD_THRESHOLD = 150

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
  { to: '/restaurants', label: '맛집 탐방' },
  { to: '/recommend', label: '오늘의 메뉴 추천' },
  { to: '/partners', label: '식당 홍보' },
  { to: '/meetings/new', label: '모임 만들기' },
  { to: '/matches', label: '내 모임' },
  { to: '/support', label: '고객 소통 창구' },
  { to: '/insights', label: '인사이트' },
  { to: '/profile', label: '프로필' },
] as const

function routeTitle(pathname: string): string {
  if (pathname === '/') return 'IEUM. — 모임 탐색'
  if (pathname === '/meetings/new') return 'IEUM. — 모임 만들기'
  if (pathname.startsWith('/meetings/')) return 'IEUM. — 모임 상세'
  if (pathname === '/matches') return 'IEUM. — 내 모임'
  if (pathname === '/insights') return 'IEUM. — 운영 인사이트'
  if (pathname === '/profile') return 'IEUM. — 프로필'
  if (pathname === '/restaurants') return 'IEUM. — 맛집 탐방'
  if (pathname === '/recommend') return 'IEUM. — 오늘의 메뉴 추천'
  if (pathname === '/partners') return 'IEUM. — 식당 홍보'
  if (pathname === '/support') return 'IEUM. — 고객 소통 창구'
  return 'IEUM. — 혼자보다 함께, 자연스럽게.'
}

export function Layout() {
  const { pathname } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const lastTrackedPath = useRef<string | null>(null)
  const desktopMoreRef = useRef<HTMLLIElement>(null)
  const keyboardOpen = useOnScreenKeyboard()

  const [desktopMorePath, setDesktopMorePath] = useState<string | null>(null)
  const [mobileSheetPath, setMobileSheetPath] = useState<string | null>(null)

  const desktopMoreOpen = desktopMorePath === pathname
  const mobileSheetOpen = mobileSheetPath === pathname

  const desktopMoreActive = DESKTOP_MORE_NAV.some((item) => pathname.startsWith(item.to))
  const mobileMoreActive = MOBILE_MORE_ITEMS.some((item) => pathname.startsWith(item.to))

  useEffect(() => {
    document.title = routeTitle(pathname)
    if (lastTrackedPath.current === pathname) return
    const isFirstLoad = lastTrackedPath.current === null
    lastTrackedPath.current = pathname

    void repositories.analytics.track('page_view', { path: pathname, referrer: document.referrer || null })
    if (!isFirstLoad) {
      window.scrollTo(0, 0)
      mainRef.current?.focus()
    }
  }, [pathname])

  useEffect(() => {
    if (!desktopMoreOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (desktopMoreRef.current && !desktopMoreRef.current.contains(event.target as Node)) {
        setDesktopMorePath(null)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDesktopMorePath(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [desktopMoreOpen])

  useEffect(() => {
    if (!mobileSheetOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileSheetPath(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileSheetOpen])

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

          {/* 데스크톱(768px+) 상단 한 줄 내비 */}
          <nav className={styles.desktopNav} aria-label="주요 메뉴">
            <ul className={styles.desktopNavList}>
              {DESKTOP_PRIMARY_NAV.map(({ to, label, end }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    end={end}
                    className={({ isActive }) => (isActive ? `${styles.navLink} ${styles.active}` : styles.navLink)}
                  >
                    <span className={styles.navLabel}>{label}</span>
                  </NavLink>
                </li>
              ))}

              <li ref={desktopMoreRef} className={styles.moreWrap}>
                <button
                  type="button"
                  className={`${styles.navLink} ${styles.moreTrigger} ${desktopMoreActive ? styles.active : ''}`}
                  aria-expanded={desktopMoreOpen}
                  aria-haspopup="menu"
                  onClick={() => setDesktopMorePath((prev) => (prev === pathname ? null : pathname))}
                >
                  <span className={styles.navLabel}>더보기</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {desktopMoreOpen && (
                  <ul className={styles.dropdown} role="menu">
                    {DESKTOP_MORE_NAV.map(({ to, label, icon: Icon }) => (
                      <li key={to} role="none">
                        <NavLink
                          to={to}
                          role="menuitem"
                          className={({ isActive }) =>
                            isActive ? `${styles.dropdownLink} ${styles.dropdownLinkActive}` : styles.dropdownLink
                          }
                        >
                          <Icon size={16} aria-hidden="true" />
                          <span>{label}</span>
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            </ul>
          </nav>

          {/* 모바일(<768px) 하단 고정 탭 바 (5칸 유지) */}
          <nav className={styles.mobileNav} aria-label="모바일 주요 메뉴">
            <ul className={styles.mobileNavList}>
              {MOBILE_TAB_ITEMS.map(({ to, label, end, icon: Icon }) => (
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
              <li>
                <button
                  type="button"
                  className={`${styles.navLink} ${styles.moreTrigger} ${mobileMoreActive || mobileSheetOpen ? styles.active : ''}`}
                  aria-expanded={mobileSheetOpen}
                  aria-controls="mobile-more-sheet"
                  onClick={() => setMobileSheetPath((prev) => (prev === pathname ? null : pathname))}
                >
                  <Menu size={20} aria-hidden="true" className={styles.navIcon} />
                  <span className={styles.navLabel}>더보기</span>
                </button>
              </li>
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

      {mobileSheetOpen && (
        <div className={styles.sheetBackdrop} onClick={() => setMobileSheetPath(null)}>
          <div
            id="mobile-more-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="더보기 메뉴"
            className={styles.sheet}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.sheetHeader}>
              <span className={styles.sheetTitle}>더보기</span>
              <button
                type="button"
                className={styles.sheetClose}
                aria-label="더보기 메뉴 닫기"
                onClick={() => setMobileSheetPath(null)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <ul className={styles.sheetList}>
              {MOBILE_MORE_ITEMS.map(({ to, label, icon: Icon }) => (
                <li key={to}>
                  <NavLink
                    to={to}
                    className={({ isActive }) =>
                      isActive ? `${styles.sheetLink} ${styles.sheetLinkActive}` : styles.sheetLink
                    }
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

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
