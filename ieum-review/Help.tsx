import { useEffect, useState } from 'react'
import type { Inquiry } from './contracts'
import { account, help, useReview } from './review'
import { readDraft, saveDraft } from './drafts'
import { useAction } from './navigation'
import s from './Review.module.css'

const topics: [Inquiry['topic'], string][] = [
  ['account', '로그인과 계정'], ['privacy', '개인정보'], ['appeal', '신고 결과나 조치에 대한 의견'], ['bug', '오류'], ['other', '그 밖의 문의'],
]
const day = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
const key = 'help'

/** The way to reach the people who run IEUM. It also works without a login, because a lost login is a reason to write. */
export function Help() {
  const { user } = useReview()
  const [list, setList] = useState<Inquiry[]>()
  const [content, setContent] = useState(readDraft<string>(key) ?? '')
  const [busy, setBusy] = useState(false)
  const reading = useAction(), sending = useAction()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let open = true
    help.list().then(rows => { if (open) setList(rows) }, e => { if (open) void reading.run(() => Promise.reject(e)) })
    return () => { open = false }
  }, [attempt]) // eslint-disable-line react-hooks/exhaustive-deps
  function write(text: string) { setContent(text); saveDraft(key, text) }
  async function send(topic: Inquiry['topic']) {
    if (busy) return
    setBusy(true)
    await sending.run(async () => {
      await help.send(topic, content.trim())
      write('')
      setAttempt(n => n + 1)
    }, account ? '문의를 보냈어요.' : '문의를 체험했어요.')
    setBusy(false)
  }
  return <div className={s.help}>
    <h1>문의하기</h1>
    <p>{account ? '운영자가 읽고 이 화면에 답을 남겨요.' : '체험이라 운영자에게 전달되지는 않아요.'} 지금 위험하다면 먼저 112에 전화하세요.</p>
    <form className={s.panel} onSubmit={e => { e.preventDefault(); void send(new FormData(e.currentTarget).get('topic') as Inquiry['topic']) }}>
      <label>무엇에 대한 문의인가요?<select name="topic" required defaultValue=""><option value="" disabled>골라 주세요</option>
        {topics.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>내용<textarea name="content" rows={5} required maxLength={1000} value={content}
        onChange={e => write(e.target.value)}
        ref={field => field?.setCustomValidity(content && !content.trim() ? '내용을 적어 주세요.' : '')} /></label>
      <small>{content.length}/1000자{account && !user && ' · 로그인하지 않으면 답은 이 브라우저에서만 보여요. 함께 쓰는 기기라면 로그인하고 보내 주세요.'}</small>
      {sending.error && <p role="alert">{sending.error}</p>}
      <button type="submit" className={s.primary} aria-disabled={busy}>{busy ? '잠시만요' : '문의 보내기'}</button>
    </form>
    {reading.error && <div className={s.problem} role="alert">{reading.error}<button type="button" className={s.small} onClick={() => { void reading.run(async () => {}); setAttempt(attempt + 1) }}>다시 시도</button></div>}
    {!!list?.length && <section className={s.panel}>
      <h2>보낸 문의</h2>
      <ul className={s.inquiries}>{list.map(row => <li key={row.id}>
        <div className={s.row}><small>{topics.find(([value]) => value === row.topic)?.[1]} · {day(row.createdAt)}</small>
          <span className={s.badge} data-tone={row.answer ? 'open' : 'wait'}>{row.answer ? '답변 완료' : '답변 기다리는 중'}</span></div>
        <p>{row.content}</p>
        {row.answer && <blockquote><b>이음 운영자</b> <small>{day(row.answeredAt!)}</small><br />{row.answer}</blockquote>}
      </li>)}</ul>
    </section>}
  </div>
}
