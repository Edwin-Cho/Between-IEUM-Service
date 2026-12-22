import { CalendarPlus, Home, MessageCircle, BarChart3, UserRound } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { dataSourceMode } from '../services'
import styles from './Layout.module.css'

const NAV_ITEMS = [
  { to: '/', label: '홈', icon: Home, end: true },
  { to: '/meetings/new', label: '모집하기', icon: CalendarPlus, end: false },
  { to: '/matches', label: '내 모임', icon: MessageCircle, end: false },
  { to: '/insights', label: '인사이트', icon: BarChart3, end: false },
  { to: '/profile', label: '프로필', icon: UserRound, end: false },
] as const

/** 기본 내비게이션 쉘 — 팀원 A(feat/design-system-layout)가 반응형 디자인으로 고도화합니다. */
export function Layout() {
  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand} aria-label="IEUM 홈">
            IEUM<span className={styles.brandDot}>.</span>
          </Link>
          <span
            className={styles.sourceBadge}
            title={dataSourceMode === 'supabase' ? 'Supabase 실데이터' : '브라우저 Mock 데이터'}
          >
            {dataSourceMode === 'supabase' ? 'LIVE' : 'DEMO'}
          </span>
        </div>
      </header>

      <nav className={styles.nav} aria-label="주요 메뉴">
        <ul className={styles.navList}>
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) => (isActive ? `${styles.navLink} ${styles.active}` : styles.navLink)}
              >
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}
