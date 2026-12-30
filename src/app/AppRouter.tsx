import type { ComponentType } from 'react'
import { Link, RouterProvider, createBrowserRouter } from 'react-router-dom'
import HomePage from '../pages/HomePage'
import { Layout } from './Layout'
import styles from './PagePlaceholder.module.css'

function NotFound() {
  return (
    <section className={styles.placeholder} aria-labelledby="not-found-title">
      <h1 id="not-found-title" className={styles.title}>페이지를 찾을 수 없어요</h1>
      <p className={styles.description}>주소를 다시 확인해 주세요.</p>
      <Link to="/">홈으로 돌아가기</Link>
    </section>
  )
}

function RoutePending() {
  return (
    <section className={styles.placeholder} aria-busy="true" role="status">
      <p className={styles.description}>페이지를 불러오는 중이에요.</p>
    </section>
  )
}

function RouteError() {
  return (
    <section className={styles.placeholder} role="alert" aria-labelledby="route-error-title">
      <h1 id="route-error-title" className={styles.title}>페이지를 불러오지 못했어요</h1>
      <p className={styles.description}>다시 시도하거나 홈으로 돌아가 주세요.</p>
      <button type="button" onClick={() => window.location.reload()}>다시 시도</button>
      <Link to="/">홈으로 돌아가기</Link>
    </section>
  )
}

/** Keep the home page eager; load the other route modules only when visited. */
const route = (load: () => Promise<{ default: ComponentType }>) =>
  async () => ({ Component: (await load()).default })

const router = createBrowserRouter([
  {
    element: <Layout />,
    HydrateFallback: RoutePending,
    ErrorBoundary: RouteError,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/meetings/new', lazy: route(() => import('../pages/CreateMeetingPage')) },
      { path: '/meetings/:id', lazy: route(() => import('../pages/MeetingDetailPage')) },
      { path: '/matches', lazy: route(() => import('../pages/MatchesPage')) },
      { path: '/profile', lazy: route(() => import('../pages/ProfilePage')) },
      { path: '/insights', lazy: route(() => import('../pages/InsightsPage')) },
      { path: '/restaurants', lazy: route(() => import('../pages/RestaurantsPage')) },
      { path: '/recommend', lazy: route(() => import('../pages/RecommendPage')) },
      { path: '/partners', lazy: route(() => import('../pages/PartnersPage')) },
      { path: '/support', lazy: route(() => import('../pages/SupportPage')) },
      { path: '/guide', lazy: route(() => import('../pages/GuidePage')) },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
