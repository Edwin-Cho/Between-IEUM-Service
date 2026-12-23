import { useEffect, useRef, useState, type ReactNode } from 'react'
import { account, signOut, useReview } from './review'
import { MIN_AGE } from './terms'
import { useAction, useBack } from './navigation'
import { Go } from './Shared'
import s from './Review.module.css'

type Step = 'login' | 'join' | 'code' | 'forgot' | 'reset'
const isTab = (step: Step) => step === 'login' || step === 'join'
const titles: Record<Step, string> = { login: '로그인', join: '회원가입', code: '이메일 확인', forgot: '비밀번호 찾기', reset: '새 비밀번호' }

export function Password({ label = '비밀번호', fresh }: { label?: string; fresh?: boolean }) {
  const [shown, setShown] = useState(false)
  return <div className={s.password}>
    <label>{label}{fresh && ' (8자 이상)'}<input name="password" type={shown ? 'text' : 'password'} required minLength={fresh ? 8 : undefined}
      maxLength={72} autoComplete={fresh ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck={false} /></label>
    <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}>비밀번호 보기</button>
  </div>
}

function Code() {
  return <label>메일로 받은 코드<input name="code" required autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={12} /></label>
}

/** Both are needed. The texts open in a new tab, so nothing typed gets lost. */
function Boxes() {
  const read = (to: string, name: string) => <a className={s.small} href={'#' + to} target="_blank" rel="noreferrer">{name} 보기<span className="visually-hidden">, 새 창</span></a>
  return <fieldset className={s.reasons}><legend className="visually-hidden">가입 조건</legend>
    <label><input type="checkbox" name="adult" required />만 {MIN_AGE}세 이상이에요</label>
    <label><input type="checkbox" name="terms" required />이용약관에 동의해요</label>
    <div className={s.reading}>{read('/terms', '이용약관')}{read('/privacy', '개인정보 처리방침')}</div>
  </fieldset>
}

/** For someone who signed up before these terms, or whose answer could not be saved. */
export function Agree() {
  const { run, error } = useAction()
  const [busy, setBusy] = useState(false)
  async function send() {
    if (busy) return
    setBusy(true)
    await run(() => account!.agree())
    setBusy(false)
  }
  return <div className={s.account}>
    <h1>계속하기 전에 확인해 주세요</h1>
    <p>처음이거나 약관이 바뀌었을 때 한 번만 물어봐요.</p>
    <form className={s.panel} onSubmit={e => { e.preventDefault(); void send() }}>
      <Boxes />
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={s.primary} aria-disabled={busy}>{busy ? '잠시만요' : '동의하고 계속하기'}</button>
    </form>
    <div className={s.wrap}>
      <button type="button" className={s.small} onClick={() => void run(signOut)}>로그아웃</button>
      <Go className={s.small} to="/profile">프로필에서 계정 삭제하기</Go>
    </div>
  </div>
}

// Counts on the button itself, so a screen reader hears the time only when it reaches the button.
function Again({ send, wait }: { send: () => Promise<boolean>; wait: number }) {
  const [left, setLeft] = useState(wait)
  useEffect(() => {
    if (!left) return
    const timer = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(timer)
  }, [left])
  return <button type="button" className={s.small} disabled={left > 0} onClick={() => { send().then(sent => { if (sent) setLeft(60) }) }}>
    코드 다시 받기{left > 0 && ` (${left}초 뒤)`}</button>
}

export function Account() {
  const { user } = useReview()
  const back = useBack()
  const [step, setStep] = useState<Step>('login')
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [moved, setMoved] = useState(false)
  const [wait, setWait] = useState(60)
  const form = useRef<HTMLFormElement>(null)
  // The login changes `user`, and that shows this page once more. Then the person goes back to where they came from.
  const signedIn = Boolean(user)
  const leave = useRef(back)
  useEffect(() => { if (signedIn) leave.current('/') }, [signedIn])
  useEffect(() => () => account?.leaveReset(), [])
  if (signedIn || !account) return null
  const { signIn, signUp, confirm, resend, requestReset, resetPassword } = account

  function show(next: Step, text = '', again = 60) {
    // The two tabs keep the focus themselves. Every other button is gone after the step, so the first field takes it.
    setMoved(!isTab(step) || !isTab(next))
    setWait(again)
    setStep(next)
    setNote(text)
    setError('')
  }
  /** False when it failed. What was typed stays. */
  async function run(task: () => Promise<unknown>) {
    if (busy) return false
    setBusy(true)
    setError('')
    try { await task(); return true } catch (e) {
      setError(e instanceof Error ? e.message : '잠시 후 다시 시도해 주세요.')
      return false
    } finally { setBusy(false) }
  }
  const value = (name: string) => String(new FormData(form.current!).get(name) ?? '')
  const submits: Record<Step, () => Promise<unknown>> = {
    async login() {
      try { await signIn(email, value('password')) } catch (e) {
        if (e instanceof Error && e.message.startsWith('이메일 인증')) return show('code', '이메일 확인이 아직 끝나지 않았어요. 받은 코드를 입력하거나 새로 받아 주세요.', 0)
        const field = form.current?.elements.namedItem('password')
        if (field instanceof HTMLInputElement) { field.value = ''; field.focus() }
        throw e
      }
    },
    async join() {
      if (!await signUp(email, value('password'), value('nickname').trim())) show('code', email + '로 코드를 보냈어요. 메일이 없으면 스팸함을 확인해 주세요. 이미 가입한 주소라면 코드가 가지 않으니 로그인해 주세요.')
    },
    code: () => confirm(email, value('code')),
    async forgot() {
      await requestReset(email)
      show('reset', '가입된 주소라면 메일을 보냈어요. 메일에 있는 코드와 새 비밀번호를 입력해 주세요.')
    },
    reset: () => resetPassword(email, value('code'), value('password')),
  }
  const address = <label>이메일<input name="email" type="email" required autoFocus={moved} maxLength={254} autoComplete="username"
    autoCapitalize="none" spellCheck={false} value={email} onChange={e => setEmail(e.target.value.trim())} /></label>
  const fields: Record<Step, ReactNode> = {
    login: <>{address}<Password /></>,
    join: <>{address}<Password fresh />
      <label>닉네임 (12자까지)<input name="nickname" required maxLength={12} pattern=".*\S.*" title="닉네임을 적어 주세요" autoComplete="nickname" /></label>
      <small>닉네임은 다른 사람에게 보이고, 이메일은 보이지 않아요.</small><Boxes /></>,
    code: <Code />,
    forgot: <>{address}<small>비밀번호를 바꿀 수 있는 코드를 메일로 보내 드려요.</small></>,
    reset: <><Code /><Password label="새 비밀번호" fresh /></>,
  }
  return <div className={s.account}>
    <h1 id="account-title">{titles[step]}</h1>
    {isTab(step) && <div className={s.segment}>
      <button type="button" aria-pressed={step === 'login'} onClick={() => show('login')}>로그인</button>
      <button type="button" aria-pressed={step === 'join'} onClick={() => show('join')}>회원가입</button>
    </div>}
    <p role="status">{note}</p>
    <form ref={form} key={step} className={s.panel} aria-labelledby="account-title" onSubmit={e => { e.preventDefault(); run(submits[step]) }}>
      {fields[step]}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={s.primary} aria-disabled={busy}>{busy ? '잠시만요' :
        { login: '로그인', join: '가입하기', code: '확인하기', forgot: '코드 받기', reset: '비밀번호 바꾸기' }[step]}</button>
    </form>
    <div className={s.wrap}>
      {step === 'login' && <button type="button" className={s.small} onClick={() => show('forgot')}>비밀번호를 잊었어요</button>}
      {step === 'code' && <Again wait={wait} send={() => run(() => resend(email))} />}
      {step === 'reset' && <Again wait={wait} send={() => run(() => requestReset(email))} />}
      {!isTab(step) && <button type="button" className={s.small} onClick={() => show('login')}>로그인으로 돌아가기</button>}
    </div>
  </div>
}
