import { useEffect, useRef, useState } from 'react'
import { ChartColumn, ChevronRight, MessageCircleQuestion, Pencil } from 'lucide-react'
import { BRAND_ARTWORK } from '../src/components/ui/artworkSources'
import { MENU_CATEGORIES, type AnalyticsSummary, type Profile as Person } from '../src/types/domain'
import { account, auth, canChat, insights, signOut, useReview } from './review'
import { useAction } from './navigation'
import { Password } from './Account'
import { Confirm, Go, Guest, SavedLink, Status, Summary } from './Shared'
import { Blocked } from './Safety'
import s from './Review.module.css'

function Editor({ profile, done }: { profile: Person; done: () => void }) {
  const { run, error } = useAction()
  return <form className={s.panel} onSubmit={e => {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    run(async () => {
      await auth.updateProfile(profile.id, {
        nickname: String(fields.get('nickname')).trim(), bio: String(fields.get('bio')).trim(),
        preferredArea: String(fields.get('area')).trim(), preferredCategories: MENU_CATEGORIES.filter(c => fields.getAll('menu').includes(c)),
      })
      done()
    }, '프로필을 저장했어요.')
  }}>
    <label>{account ? '닉네임' : '체험 닉네임'}<input name="nickname" autoFocus maxLength={12} required defaultValue={profile.nickname} /></label>
    <label>한 줄 소개<textarea name="bio" maxLength={120} defaultValue={profile.bio} /></label>
    <label>활동 지역<input name="area" maxLength={20} required defaultValue={profile.preferredArea} /></label>
    <fieldset className={s.wrap}><legend>선호 메뉴</legend>{MENU_CATEGORIES.map(c =>
      <label className={s.check} key={c}><input type="checkbox" name="menu" value={c} defaultChecked={profile.preferredCategories.includes(c)} />{c}</label>)}</fieldset>
    {!account && <small>실제 개인정보 대신 가상의 정보를 사용해 주세요.</small>}
    {error && <p role="alert">{error}</p>}
    <div className={s.pair}><button type="button" className={s.secondary} onClick={done}>취소</button>
      <button type="submit" className={s.primary}>프로필 저장</button></div>
  </form>
}

/** Says what goes and what stays before it asks for the password. */
function Leave() {
  const { user, meals, requests } = useReview()
  const { run, error } = useAction()
  const busy = useRef(false)
  const open = meals.filter(m => m.status !== 'CLOSED')
  const hosted = open.filter(m => m.hostId === user).length
  const joined = open.filter(m => requests.some(p => p.meetingId === m.id && p.userId === user && p.status !== 'CANCELLED')).length
  function leave(values: FormData) {
    if (busy.current) return
    busy.current = true // Until it fails. After it worked, a second tap has nothing left to do.
    void run(() => account!.remove(String(values.get('password'))).catch(e => { busy.current = false; throw e }), '계정을 삭제했어요.')
  }
  return <div className={s.leave}>
    <Confirm label="계정 삭제" small question="계정을 삭제할까요? 되돌릴 수 없어요." action="삭제하기" onConfirm={leave} fields={<>
      {hosted > 0 && <p>직접 만든 예정 모임 {hosted}개는 사라져요. 신청한 사람이 있으면 취소됐다고 알려요.</p>}
      {joined > 0 && <p>신청했거나 참여하는 예정 모임 {joined}개에서 빠져요.</p>}
      <p>프로필, 북마크, 내가 보낸 메시지가 지워져요. 함께한 지난 모임에는 ‘탈퇴한 이웃’으로 남아요.</p>
      <Password />
    </>} />
    {error && <p role="alert">{error}</p>}
  </div>
}

export function Profile() {
  const { user, person, meals, answers } = useReview()
  const [editing, setEditing] = useState<boolean>()
  const { run, error } = useAction()
  const p = person(user)
  const next = meals.filter(m => m.status !== 'CLOSED' && canChat(m)).sort((a, b) => a.meetAt.localeCompare(b.meetAt))[0]
  return <>
    <h1>프로필</h1>
    <div className={s.profile}>
      {!p ? <Guest /> : editing ? <Editor profile={p} done={() => setEditing(false)} /> :
        <section className={s.profileCard}>
          <div className={s.banner}><img src={BRAND_ARTWORK.hero.src} alt="" /></div>
          <div className={s.bio}>
            <b className={s.avatar}>{p.nickname.slice(0, 1)}</b>
            <div className={s.row}><h2>{p.nickname}</h2><button autoFocus={editing === false} onClick={() => setEditing(true)}><Pencil />프로필 수정</button></div>
            <p>{p.bio}</p>
            <div className={s.wrap}>{[p.preferredArea, ...p.preferredCategories].map((v, i) => <span key={i}>{v}</span>)}</div>
          </div>
        </section>}
      <div className={s.stack}>
        {p && <section className={s.panel}>
          <div className={s.row}><h2>다가오는 모임</h2><Go to={'/matches' + (next ? '?tab=' + (next.hostId === user ? 'host' : 'guest') : '')}>내 모임<ChevronRight /></Go></div>
          {next ? <Go to={'/meetings/' + next.id} id="next"><Summary meal={next}><Status meal={next} /></Summary></Go>
            : <p>확정된 모임이 없어요.</p>}
        </section>}
        <section className={s.panel}>
          <SavedLink />
          <Go className={s.line} id="stats" to="/insights"><span className={s.inline}><ChartColumn />운영 인사이트</span><ChevronRight /></Go>
          <Go className={s.line} id="ask" to="/help"><span className={s.inline}><MessageCircleQuestion />문의하기{!!answers && <b className={s.counter}>새 답변 {answers}</b>}</span><ChevronRight /></Go>
          {p && <button className={s.line} onClick={() => run(signOut)}>{account ? '로그아웃' : '체험 로그아웃'}<ChevronRight /></button>}
          {error && <p role="alert">{error}</p>}
        </section>
        <Blocked />
        {p && account && <Leave />}
      </div>
    </div>
  </>
}

export function Insights() { return insights ? <Figures /> : <Example /> }

function Figures() {
  const [data, setData] = useState<AnalyticsSummary>()
  const { run, error } = useAction()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => { void run(async () => setData(await insights!.getSummary())) /* once for each attempt */ }, [attempt]) // eslint-disable-line react-hooks/exhaustive-deps
  const visits = (event: string) => data?.funnelSessions.find(step => step.event === event)?.sessions ?? 0
  const steps = [['방문', 'page_view'], ['모임 조회', 'meeting_viewed'], ['참여 신청', 'join_requested'], ['채팅 시작', 'chat_message_sent']]
  const popular = data?.categoryStats.filter(c => c.joinCount).sort((a, b) => b.joinCount - a.joinCount).slice(0, 5)
  return <>
    <h1>운영 인사이트</h1>
    <p>지금까지의 이용 기록을 모두 더한 숫자예요. 누구의 기록인지는 볼 수 없어요.</p>
    {error && <div className={s.problem} role="alert">{error}<button type="button" className={s.small} onClick={() => setAttempt(attempt + 1)}>다시 시도</button></div>}
    {!data && !error && <p className={s.loading} role="status">불러오는 중이에요.</p>}
    {data && <>
      <div className={s.metrics}>
        {[['만든 모임', data.totalMeetings], ['참여 신청', data.activeJoinRequests], ['확정된 모임', data.confirmedMatches], ['대화한 모임', data.chattedConfirmedMatches]].map(([label, value]) =>
          <div key={label}><p>{label}</p><b>{value}</b></div>)}
      </div>
      <div className={s.nearby}>
        <section className={s.panel}><h2>방문부터 채팅까지</h2>
          {steps.map(([label, event]) => <div key={event}>
            <div className={s.row}>{label}<b>{visits(event)}회</b></div>
            <progress aria-label={label} max={Math.max(1, visits('page_view'))} value={visits(event)} />
          </div>)}
          <small>탭을 열고 닫을 때까지를 1회로 세요. 180일이 지난 기록은 지워요.</small>
        </section>
        <section className={s.panel}>
          <h2>신청이 많은 메뉴</h2>
          {popular?.length ? popular.map(c => <div className={s.line} key={c.menuCategory}>{c.menuCategory}<b>{c.joinCount}명</b></div>) : <p>아직 신청이 없어요.</p>}
        </section>
      </div>
    </>}
  </>
}

function Example() {
  const funnel = [['모임 조회', 120], ['참여 신청', 48], ['참여 확정', 36], ['채팅 시작', 27]] as const
  const popular = [['삼겹살', 23], ['닭갈비', 15], ['보쌈', 10]] as const
  return <>
    <div className={s.row}><h1>운영 인사이트</h1><span className={s.badge} data-tone="wait">시연용 데이터</span></div>
    <p>가상의 일주일을 집계한 예시예요. 실제 이용 기록은 포함하지 않았어요.</p>
    <div className={s.metrics}>
      {funnel.slice(0, 3).map(([label, value]) => <div key={label}><p>{label}</p><b>{value}명</b></div>)}
      <div><p>신청 대비 확정률</p><b>{100 * funnel[2][1] / funnel[1][1]}%</b></div>
    </div>
    <div className={s.nearby}>
      <section className={s.panel}><h2>조회부터 채팅까지</h2>
        {funnel.map(([label, value]) => <div key={label}>
          <div className={s.row}>{label}<b>{value}명</b></div>
          <progress aria-label={label} max={120} value={value} />
        </div>)}
        <small>막대의 기준은 모임을 조회한 120명이에요.</small>
      </section>
      <section className={s.panel}>
        <h2>신청이 많은 메뉴</h2>
        {popular.map(([name, count]) => <div className={s.line} key={name}>{name}<b>{count}명</b></div>)}
        <p className={s.note}>신청한 48명 중 36명이 확정됐어요. 그중 27명이 대화를 시작했어요.</p>
      </section>
    </div>
  </>
}
