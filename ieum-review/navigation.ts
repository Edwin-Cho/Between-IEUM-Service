import { useLayoutEffect, useState } from 'react'
import { useLocation, useNavigate, useNavigationType, type Location } from 'react-router-dom'
import { useToast } from '../src/components/ui/toastContext'

const positions = new Map<string, { y: number; focus: string }>()
// Direct hash changes may reuse the browser's default location key.
function entry(loc: Location) {
  return JSON.stringify([loc.key, loc.pathname, loc.search])
}
export function remember(loc: Location, focus: string) {
  if (positions.size >= 100) positions.delete(positions.keys().next().value ?? '')
  positions.set(entry(loc), { y: window.scrollY, focus })
}

// An action often removes the button that had focus. Move to the result instead of losing the place.
function catchFocus(id = '') {
  if (document.activeElement && document.activeElement !== document.body) return
  const target = document.getElementById(id) ?? document.querySelector<HTMLElement>('main')
  target?.focus({ preventScroll: true })
}
export function recoverFocus(id?: string) { setTimeout(() => catchFocus(id)) }

export function useReturn() {
  const loc = useLocation()
  const mode = useNavigationType()
  useLayoutEffect(() => {
    if (mode === 'REPLACE' && loc.state?.filter) return catchFocus()
    const position = mode === 'POP' && positions.get(entry(loc))
    const link = position && document.getElementById(position.focus)
    const target = link || document.querySelector<HTMLElement>('main')
    target?.focus({ preventScroll: true })
    window.scrollTo(0, position ? position.y : 0)
  }, [loc, mode])
  return useBack()
}

export function useBack() {
  const loc = useLocation()
  const navigate = useNavigate()
  return (fallback: string) => {
    if (loc.state?.parent && window.history.state?.idx > 0) navigate(-1)
    else navigate(fallback, { replace: true })
  }
}

export function useQuery() {
  const loc = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(loc.search)
  function change(values: Record<string, string>, clear = false) {
    const next = new URLSearchParams(clear ? '' : params)
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    navigate({ search: next.toString() }, { replace: true, state: { ...loc.state, filter: true } })
  }
  return { get: (key: string) => params.get(key) ?? '', change }
}

// One message at a time, so an earlier result is never read as the latest.
const shown = { id: '' }
export function useMessage() {
  const toast = useToast()
  return (message: string, tone: 'success' | 'error' = 'success') => {
    if (shown.id) toast.dismiss(shown.id)
    shown.id = message && toast.show({ message, tone })
  }
}

export function useAction() {
  const [error, setError] = useState('')
  const say = useMessage()
  async function run(task: () => Promise<unknown>, done = '', focus?: string) {
    setError('')
    try {
      await task()
      if (done) say(done)
      recoverFocus(focus)
    }
    catch (e) { setError(e instanceof Error ? e.message : '다시 시도해 주세요.') }
  }
  return { error, run }
}
