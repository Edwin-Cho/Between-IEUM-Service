import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { CalendarCheck, CirclePlus, ChevronLeft, ChevronRight, House, Search, UserRound } from 'lucide-react'
import '../src/styles/global.css'
import { ToastProvider } from '../src/components/ui/Toast'
import { account, canChat, reload, track, useReview } from './review'
import { recoverFocus, useReturn } from './navigation'
import { useNews } from './news'
import { Empty, Go, Identity, When } from './Shared'
import { Account, Agree } from './Account'
import { Legal } from './Legal'
import { Detail, Explore, Home } from './Discover'
import { Nearby, Saved } from './Places'
import { Create } from './Create'
import { Chat, Matches } from './Gatherings'
import { Help } from './Help'
import { Insights, Profile } from './Profile'
import s from './Review.module.css'

const tabs = [
  ['/', '홈', House], ['/explore', '모임 찾기', Search], ['/create', '만들기', CirclePlus],
  ['/matches', '내 모임', CalendarCheck], ['/profile', '프로필', UserRound],
] as const
const titles: Record<string, string> = {
  ...Object.fromEntries(tabs.map(([path, label]) => [path, label])),
  '/saved': '저장한 모임', '/nearby': '주변 식당', '/insights': '인사이트', '/login': '로그인',
  '/help': '문의하기', '/terms': '이용약관', '/privacy': '개인정보 처리방침',
}
// Page names that differ from the shorter menu and Back labels.
const pages: Record<string, string> = { '/create': '모임 만들기', '/nearby': '주변 식당 지도', '/insights': '운영 인사이트' }

/** Open without an agreement: the texts themselves, questions, and the profile, where an account can be deleted. */
const open = ['/terms', '/privacy', '/help', '/profile']

export function Review() {
  const { pathname, state, search } = useLocation()
  const back = useReturn()
  const { user, meals, phase, problem, mustAgree } = useReview()
  const news = useNews().length
  const chat = pathname.startsWith('/chat/')
  const meal = chat && meals.find(m => m.id === pathname.split('/')[2] && canChat(m))
  const editing = pathname === '/create' && new URLSearchParams(search).has('edit')
  const parent: string = state?.parent || ''
  const fallback = chat || editing ? '/matches' : pathname === '/insights' ? '/profile' : ['/login', '/help', '/terms', '/privacy'].includes(pathname) ? '/' : '/explore'
  const child = !tabs.some(([path]) => path === pathname) || (pathname === '/create' && !!search)
  const active = !child ? pathname : parent === '/' ? '/' : parent === '/matches' ? '/matches' : fallback
  const name = phase !== 'ready' && !chat ? '이음' : chat ? (meal ? meal.title + ' 채팅' : '모임 채팅')
    : pathname.startsWith('/meetings/') ? meals.find(m => m.id === pathname.split('/')[2])?.title ?? '모임을 찾을 수 없어요'
      : editing ? '모임 수정' : pages[pathname] ?? titles[pathname] ?? '페이지를 찾을 수 없어요'
  useEffect(() => { document.title = (phase === 'ready' ? name + ' · ' : '') + 'IEUM.' }, [name, phase])
  useEffect(() => track('page_view', { path: pathname }), [pathname])
  const again = <button className={phase === 'failed' ? s.primary : s.small} onClick={() => reload().then(() => recoverFocus())}>다시 시도</button>
  return <div className={s.app} data-chat={chat}>
    <header className={s.header}>
      <button className={s.skip} onClick={() => document.querySelector('main')?.focus()}>본문으로 건너뛰기</button>
      <div>
        {child ? <button id="back" className={s.back} onClick={() => back(fallback)}>
          <ChevronLeft />{titles[parent] ?? (parent.startsWith('/meetings/') ? '모임 상세' : titles[fallback])}
        </button> : <Go className={s.logo} to="/">IEUM<span>.</span></Go>}
        {chat ? <div className={s.roomTitle}><h1>{meal ? meal.menuCategory + ' 모임' : '모임 채팅'}</h1>
          {meal && <small><When meal={meal} /></small>}</div> :
          <nav className={s.tabs} aria-label="주요 메뉴">
            {tabs.map(([path, label, Icon]) => <Go key={path} to={path} id={'tab-' + label.replace(' ', '')} active={active === path}>
              <Icon />{label}{path === '/matches' && news > 0 && <><b className={s.count} aria-hidden="true">{news > 9 ? '9+' : news}</b>
                <span className="visually-hidden">, 새 소식 {news}개</span></>}</Go>)}
          </nav>}
        <Identity />
      </div>
    </header>
    <main key={user || 'guest'} tabIndex={-1}>
      {problem && phase === 'ready' && <div className={s.problem} role="alert">{problem.text}{problem.retry && again}</div>}
      {phase !== 'ready' && !chat && <h1 className="visually-hidden">{name}</h1>}
      {phase === 'loading' && <p className={s.loading} role="status">불러오는 중이에요.</p>}
      {phase === 'failed' && <Empty title="내용을 불러오지 못했어요"><p role="alert">{problem?.text}</p>{again}</Empty>}
      {phase === 'ready' && mustAgree && !open.includes(pathname) ? <Agree /> : phase === 'ready' && <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/explore" element={<Explore />} />
        <Route path="/meetings/:id" element={<Detail />} />
        <Route path="/create" element={<Create />} />
        <Route path="/matches" element={<Matches />} />
        <Route path="/chat/:id" element={<Chat />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/nearby" element={<Nearby />} />
        <Route path="/saved" element={<Saved />} />
        <Route path="/help" element={<Help />} />
        {account && <><Route path="/login" element={<Account />} />
          <Route path="/terms" element={<Legal about="terms" />} />
          <Route path="/privacy" element={<Legal about="privacy" />} /></>}
        <Route path="*" element={<Empty title="페이지를 찾을 수 없어요"><Go to="/">홈으로</Go></Empty>} />
      </Routes>}
    </main>
    {!chat && <footer><span>IEUM.{!account && ' · 체험 모드'}</span><div>
      {account && <><Go to="/terms">이용약관</Go><Go to="/privacy"><b>개인정보 처리방침</b></Go></>}
      <Go to="/help">문의하기</Go>
      <Go id="footer-insights" to="/insights">운영 인사이트<ChevronRight /></Go></div></footer>}
  </div>
}

history.scrollRestoration = 'manual'
createRoot(document.getElementById('root')!).render(<HashRouter><ToastProvider><Review /></ToastProvider></HashRouter>)
