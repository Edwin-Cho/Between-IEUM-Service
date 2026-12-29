import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BookOpen,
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
import { safeReferrerOrigin } from '../features/analytics/referrer'
import { useSlidingIndicator } from '../features/discovery/useSlidingIndicator'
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
  { to: '/guide', label: '이용 안내', icon: BookOpen },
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
  { to: '/guide', label: '이용 안내', icon: BookOpen },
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
  { to: '/guide', label: '이용 안내' },
] as const

function routeTitle(pathname: string): string {
  if (pathname === '/') return 'IEUM. — 모임 탐색'
  if (pathname === '/meetings/new') return 'IEUM. — 모임 만들기'
  if (pathname.startsWith('/meetings/')) return 'IEUM. — 모임 상세'
  if (pathname === '/matches') return 'IEUM. — 내 모임'
  if (pathname === '/insights') return 'IEUM. — 운영 인사이트'
  if (pathname === '/guide') return 'IEUM. — 이용 안내'
  if (pathname === '/profile') return 'IEUM. — 프로필'
  if (pathname === '/restaurants') return 'IEUM. — 맛집 탐방'
  if (pathname === '/recommend') return 'IEUM. — 오늘의 메뉴 추천'
  if (pathname === '/partners') return 'IEUM. — 식당 홍보'
  if (pathname === '/support') return 'IEUM. — 고객 소통 창구'
  return 'IEUM. — 혼자보다 함께, 자연스럽게.'
}

export function Layout() {
  const { pathname, key: locationKey } = useLocation()
  const mainRef = useRef<HTMLElement>(null)
  const lastTrackedPath = useRef<string | null>(null)
  const desktopMoreRef = useRef<HTMLLIElement>(null)
  const desktopMoreTrigger = useRef<HTMLButtonElement>(null)
  const mobileMoreTrigger = useRef<HTMLButtonElement>(null)
  const mobileSheetRef = useRef<HTMLDialogElement>(null)
  const mobileCloseRef = useRef<HTMLButtonElement>(null)
  const keyboardOpen = useOnScreenKeyboard()

  const [footerNavOpen, setFooterNavOpen] = useState(false)
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false)
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false)
  // 현재 history entry에서만 펼침 상태를 유지한다. 뒤로 가기로 이전 메뉴가 다시 열리지 않는다.
  const [menuLocationKey, setMenuLocationKey] = useState(locationKey)
  if (menuLocationKey !== locationKey) {
    setMenuLocationKey(locationKey)
    setFooterNavOpen(false)
    setDesktopMoreOpen(false)
    setMobileSheetOpen(false)
  }

  const desktopMoreActive = DESKTOP_MORE_NAV.some((item) => pathname.startsWith(item.to))
  const mobileMoreActive = MOBILE_MORE_ITEMS.some((item) => pathname.startsWith(item.to))
  const navActiveSelector = ':scope > li > a[aria-current="page"], :scope > li > button[data-route-active="true"]'
  const { containerRef: desktopNavListRef, indicatorRef: desktopIndicatorRef } = useSlidingIndicator<HTMLUListElement, HTMLLIElement>(navActiveSelector, pathname)
  const { containerRef: mobileNavListRef, indicatorRef: mobileIndicatorRef } = useSlidingIndicator<HTMLUListElement, HTMLLIElement>(navActiveSelector, pathname)

  useEffect(() => {
    document.title = routeTitle(pathname)
    if (lastTrackedPath.current === pathname) return
    const isFirstLoad = lastTrackedPath.current === null
    lastTrackedPath.current = pathname

    void repositories.analytics.track('page_view', { path: pathname, referrer: safeReferrerOrigin(document.referrer) })
    if (!isFirstLoad) {
      window.scrollTo(0, 0)
      mainRef.current?.focus()
    }
  }, [pathname])

  useEffect(() => {
    if (!desktopMoreOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (desktopMoreRef.current && !desktopMoreRef.current.contains(event.target as Node)) {
        setDesktopMoreOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setDesktopMoreOpen(false)
      if (desktopMoreRef.current?.contains(document.activeElement)) {
        desktopMoreTrigger.current?.focus({ preventScroll: true })
      }
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [desktopMoreOpen])

  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 768px)')
    const onChange = () => {
      if (desktop.matches) setMobileSheetOpen(false)
      else setDesktopMoreOpen(false)
    }
    desktop.addEventListener('change', onChange)
    return () => desktop.removeEventListener('change', onChange)
  }, [])

  useLayoutEffect(() => {
    const sheet = mobileSheetRef.current
    if (!mobileSheetOpen || !sheet) return
    const trigger = mobileMoreTrigger.current
    const previousOverflow = document.body.style.overflow

    // showModal은 브라우저 수준에서 배경을 inert로 만들어 포인터/지원기기의 접근도 막는다.
    sheet.showModal()
    document.body.style.overflow = 'hidden'
    mobileCloseRef.current?.focus({ preventScroll: true })

    return () => {
      if (sheet.open) sheet.close()
      document.body.style.overflow = previousOverflow
      if (trigger?.getClientRects().length) trigger.focus({ preventScroll: true })
    }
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
            <ul ref={desktopNavListRef} className={styles.desktopNavList}>
              <li ref={desktopIndicatorRef} className={styles.navIndicator} aria-hidden="true" data-testid="desktop-nav-indicator" />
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

              <li
                ref={desktopMoreRef}
                className={styles.moreWrap}
                onBlur={(event) => {
                  if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
                    setDesktopMoreOpen(false)
                  }
                }}
              >
                <button
                  ref={desktopMoreTrigger}
                  type="button"
                  className={`${styles.navLink} ${styles.moreTrigger} ${desktopMoreActive ? styles.active : ''}`}
                  data-route-active={desktopMoreActive ? 'true' : undefined}
                  aria-expanded={desktopMoreOpen}
                  aria-controls="desktop-more-menu"
                  onClick={() => setDesktopMoreOpen((prev) => !prev)}
                >
                  <span className={styles.navLabel}>더보기</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                <ul className={styles.dropdown} id="desktop-more-menu" hidden={!desktopMoreOpen}>
                  {DESKTOP_MORE_NAV.map(({ to, label, icon: Icon }) => (
                    <li key={to}>
                      <NavLink
                        to={to}
                        onClick={() => setDesktopMoreOpen(false)}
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
              </li>
            </ul>
          </nav>

          {/* 모바일(<768px) 하단 고정 탭 바 (5칸 유지) */}
          <nav className={styles.mobileNav} aria-label="모바일 주요 메뉴">
            <ul ref={mobileNavListRef} className={styles.mobileNavList}>
              <li ref={mobileIndicatorRef} className={styles.navIndicator} aria-hidden="true" data-testid="mobile-nav-indicator" />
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
                  ref={mobileMoreTrigger}
                  type="button"
                  className={`${styles.navLink} ${styles.moreTrigger} ${mobileMoreActive || mobileSheetOpen ? styles.active : ''}`}
                  data-route-active={mobileMoreActive ? 'true' : undefined}
                  aria-expanded={mobileSheetOpen}
                  aria-haspopup="dialog"
                  aria-controls="mobile-more-sheet"
                  onClick={() => setMobileSheetOpen(true)}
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

      <dialog
        ref={mobileSheetRef}
        id="mobile-more-sheet"
        aria-modal="true"
        aria-labelledby="mobile-more-title"
        className={styles.sheet}
        onCancel={(event) => {
          event.preventDefault()
          setMobileSheetOpen(false)
        }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientY < rect.top || event.clientY > rect.bottom ||
              event.clientX < rect.left || event.clientX > rect.right) {
            setMobileSheetOpen(false)
          }
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]'))
          const first = items[0]
          const last = items[items.length - 1]
          if (!first || !last) return
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault()
            first.focus()
          }
        }}
      >
        <div className={styles.sheetHeader}>
          <h2 id="mobile-more-title" className={styles.sheetTitle}>더보기</h2>
          <button
            ref={mobileCloseRef}
            type="button"
            className={styles.sheetClose}
            aria-label="더보기 메뉴 닫기"
            onClick={() => setMobileSheetOpen(false)}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <ul className={styles.sheetList}>
          {MOBILE_MORE_ITEMS.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                onClick={() => setMobileSheetOpen(false)}
                className={({ isActive }) => (isActive ? `${styles.sheetLink} ${styles.sheetLinkActive}` : styles.sheetLink)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </dialog>

      <ToastProvider>
        <main id="main-content" ref={mainRef} tabIndex={-1} className={styles.main}>
          <Outlet />
        </main>
      </ToastProvider>

      <footer className={styles.footer}>
        <div className={styles.footerInner} data-expanded={footerNavOpen}>
          <div className={styles.footerBrand}>
            <p className={styles.footerLogo}>
              IEUM<span className={styles.brandDot}>.</span>
            </p>
            <p className={styles.footerSlogan}>혼자보다 함께, 자연스럽게. · Connected by Purpose.</p>
            <p className={styles.footerPhilosophy}>식사는 시작이고, 연결은 가치다.</p>
          </div>

          <button
            type="button"
            className={styles.footerToggle}
            aria-expanded={footerNavOpen}
            aria-controls="footer-site-links"
            onClick={() => setFooterNavOpen(open => !open)}
          >
            전체 메뉴 <ChevronDown size={14} aria-hidden="true" />
          </button>
          <nav id="footer-site-links" className={styles.footerNav} aria-label="바닥글 메뉴">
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
