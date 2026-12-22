import { Link, RouterProvider, createBrowserRouter } from 'react-router-dom'
import CreateMeetingPage from '../pages/CreateMeetingPage'
import HomePage from '../pages/HomePage'
import InsightsPage from '../pages/InsightsPage'
import MatchesPage from '../pages/MatchesPage'
import MeetingDetailPage from '../pages/MeetingDetailPage'
import ProfilePage from '../pages/ProfilePage'
import { Layout } from './Layout'
import styles from './PagePlaceholder.module.css'

function NotFound() {
  return (
    <section className={styles.placeholder} aria-labelledby="not-found-title">
      <h1 id="not-found-title" className={styles.title}>
        페이지를 찾을 수 없어요
      </h1>
      <p className={styles.description}>주소를 다시 확인해 주세요.</p>
      <Link to="/">홈으로 돌아가기</Link>
    </section>
  )
}

/** 6개 MVP 라우트 (팀장 소유 — 경로 추가·변경은 팀장과 협의) */
const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/meetings/new', element: <CreateMeetingPage /> },
      { path: '/meetings/:id', element: <MeetingDetailPage /> },
      { path: '/matches', element: <MatchesPage /> },
      { path: '/profile', element: <ProfilePage /> },
      { path: '/insights', element: <InsightsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function AppRouter() {
  return <RouterProvider router={router} />
}
