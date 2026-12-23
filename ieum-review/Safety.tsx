import { useEffect, useRef, useState } from 'react'
import { ChevronRight, X } from 'lucide-react'
import type { Meal, Report } from './contracts'
import { account, canChat, safety, useReview } from './review'
import { useAction } from './navigation'
import { Go } from './Shared'
import s from './Review.module.css'

const reasons: [Report['reason'], string][] = [
  ['no_show', '안 나왔어요'], ['harassment', '괴롭힘이나 불쾌한 말'], ['unsafe', '안전하지 않다고 느꼈어요'],
  ['spam', '광고나 사기'], ['other', '그 밖의 문제'],
]
/** Who it is about, and where it happened. A message is reported together with its text. */
export interface About { meal: Meal; id: string; messageId?: string }

/** A quiet button beside a person. Guests and the own name have none. */
export function Care({ meal, id }: About) {
  const { user, person } = useReview()
  const [open, setOpen] = useState(false)
  if (!safety || !user || user === id) return null
  return <>
    <button type="button" className={s.care} aria-label={person(id)?.nickname + '님 신고·차단'} onClick={() => setOpen(true)}>신고·차단</button>
    {open && <CareDialog meal={meal} id={id} onClose={() => setOpen(false)} />}
  </>
}

export function CareDialog({ meal, id, messageId, onClose }: About & { onClose: () => void }) {
  const { user, person, blocked, messages, requests } = useReview()
  const [step, setStep] = useState<'choose' | 'report' | 'sent' | 'block'>('choose')
  const [details, setDetails] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const { run, error } = useAction()
  useEffect(() => dialog.current?.showModal(), [])
  const name = person(id)?.nickname + '님'
  const off = blocked.includes(id)
  const said = messageId && messages(meal.id).find(row => row.id === messageId)?.content
  const seated = meal.status !== 'CLOSED' && canChat(meal)
    && (id === meal.hostId || requests.some(p => p.meetingId === meal.id && p.userId === id && p.status === 'CONFIRMED'))
  const close = () => dialog.current?.close()
  const act = async (task: () => Promise<unknown>, done?: string) => {
    if (busy) return
    setBusy(true)
    await run(task, done)
    setBusy(false)
  }
  return <dialog ref={dialog} className={s.dialog} aria-labelledby="care-title" onClose={onClose}>
    <div className={s.row}>
      <h2 id="care-title">{{ choose: name, report: name + ' 신고', sent: account ? '신고를 보냈어요' : '신고를 체험했어요', block: name + '을 차단할까요?' }[step]}</h2>
      <button type="button" aria-label="닫기" onClick={close}><X /></button>
    </div>
    {said && step !== 'block' && step !== 'sent' && <blockquote className={s.said}>{said}</blockquote>}
    {step === 'choose' && <>
      <button type="button" className={s.line} onClick={() => setStep('report')}>신고하기<ChevronRight /></button>
      {off ? <button type="button" className={s.line} onClick={() => act(async () => { await safety!.unblock(id); close() }, name + ' 차단을 풀었어요.')}>차단 풀기<ChevronRight /></button>
        : <button type="button" className={s.line} onClick={() => setStep('block')}>차단하기<ChevronRight /></button>}
    </>}
    {step === 'report' && <form className={s.confirm} onSubmit={e => {
      e.preventDefault()
      const reason = new FormData(e.currentTarget).get('reason') as Report['reason']
      act(async () => {
        await safety!.report({ meetingId: meal.id, reason, details, messageId, userId: messageId || id === meal.hostId ? undefined : id })
        setStep('sent')
      })
    }}>
      <p>지금 위험하다면 먼저 112에 전화하세요.</p>
      <fieldset className={s.reasons}><legend>무슨 일이 있었나요?</legend>{reasons.map(([value, label], i) =>
        <label key={value}><input type="radio" name="reason" value={value} required autoFocus={!i} />{label}</label>)}</fieldset>
      <label>자세한 내용 (선택)<textarea name="details" rows={3} maxLength={500} value={details} onChange={e => setDetails(e.target.value)} /></label>
      <small>{details.length}/500자 · {name}에게는 누가 신고했는지 알리지 않아요.</small>
      <button type="submit" className={s.primary} aria-disabled={busy}>신고 보내기</button>
    </form>}
    {step === 'sent' && <div className={s.confirm}>
      <p role="alert" className={s.calm}>{account ? '운영자가 확인할게요.' : '체험이라 실제로 접수되지는 않아요.'}{!off && ' ' + name + '을 다시 만나고 싶지 않다면 차단할 수 있어요.'}</p>
      <div className={s.pair}>
        <button type="button" autoFocus className={off ? s.primary : s.secondary} onClick={close}>닫기</button>
        {!off && <button type="button" className={s.primary} onClick={() => setStep('block')}>차단하기</button>}
      </div>
    </div>}
    {step === 'block' && <div className={s.confirm}>
      <p>서로의 모임에 신청할 수 없고, 기다리던 신청은 끝나요. {name}의 모임은 목록에서 숨기고, 차단했다고 알리지 않아요.</p>
      {seated && <p>함께 확정된 이 모임은 그대로예요. 만나고 싶지 않다면 <Go className={s.inText} to={'/matches?tab=' + (user === meal.hostId ? 'host' : 'guest') + '&selected=' + meal.id}>내 모임</Go>에서
        {user === meal.hostId ? ' 내보내 주세요.' : ' 참여를 취소해 주세요.'}</p>}
      <div className={s.pair}>
        <button type="button" autoFocus className={s.secondary} onClick={close}>돌아가기</button>
        <button type="button" className={s.primary} aria-disabled={busy}
          onClick={() => act(async () => { await safety!.block(id); close() }, name + '을 차단했어요. 프로필에서 풀 수 있어요.')}>차단하기</button>
      </div>
    </div>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}

/** Everyone else at the table, for a guest or after the meal. Only then can someone say that a person did not come. */
export function Company({ meal: m }: { meal: Meal }) {
  const { user, person, requests } = useReview()
  const ids = [m.hostId, ...requests.filter(p => p.meetingId === m.id && p.status === 'CONFIRMED').map(p => p.userId)].filter(id => id !== user)
  if (!safety || !ids.length) return null
  return <details className={s.company}>
    <summary>함께하는 사람 {ids.length}명</summary>
    {ids.map(id => <div className={s.diner} key={id}><span>{person(id)?.nickname}{id === m.hostId && ' · 호스트'}</span><Care meal={m} id={id} /></div>)}
  </details>
}

export function Blocked() {
  const { blocked, person } = useReview()
  const { run, error } = useAction()
  if (!blocked.length) return null
  return <section className={s.panel}>
    <h2>차단한 사람</h2>
    {blocked.map(id => <div className={s.diner} key={id}><span>{person(id)?.nickname}</span>
      <button type="button" className={s.small} aria-label={person(id)?.nickname + '님 차단 풀기'}
        onClick={() => run(() => safety!.unblock(id), person(id)?.nickname + '님 차단을 풀었어요.')}>차단 풀기</button></div>)}
    {error && <p role="alert">{error}</p>}
  </section>
}
