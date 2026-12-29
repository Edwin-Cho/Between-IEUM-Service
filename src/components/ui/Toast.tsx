import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react'
import { ToastContext, type ToastApi, type ToastOptions, type ToastTone } from './toastContext'
import styles from './Toast.module.css'

interface ToastItem extends ToastOptions {
  id: string
  tone: ToastTone
}

const ICONS = { success: CheckCircle2, info: Info, error: AlertCircle } as const
const DEFAULT_DURATION = 4000

interface ToastTimer {
  timeout: number | null
  remaining: number
  startedAt: number
  holds: Set<'focus' | 'pointer'>
}

/**
 * 토스트 영역. 알림 영역(role=status / role=alert)은 항상 DOM 에 두어
 * 스크린 리더가 새 메시지를 놓치지 않게 합니다.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const timers = useRef(new Map<string, ToastTimer>())

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer?.timeout != null) window.clearTimeout(timer.timeout)
    timers.current.delete(id)
    setItems((list) => list.filter((t) => t.id !== id))
  }, [])

  const schedule = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (!timer || timer.timeout !== null || timer.holds.size) return
    timer.startedAt = performance.now()
    timer.timeout = window.setTimeout(() => dismiss(id), Math.max(0, timer.remaining))
  }, [dismiss])

  const hold = useCallback((id: string, reason: 'focus' | 'pointer') => {
    const timer = timers.current.get(id)
    if (!timer) return
    timer.holds.add(reason)
    if (timer.timeout !== null) {
      window.clearTimeout(timer.timeout)
      timer.timeout = null
      timer.remaining = Math.max(0, timer.remaining - (performance.now() - timer.startedAt))
    }
  }, [])

  const resume = useCallback((id: string, reason: 'focus' | 'pointer') => {
    const timer = timers.current.get(id)
    if (!timer) return
    timer.holds.delete(reason)
    schedule(id)
  }, [schedule])

  const show = useCallback(
    (options: ToastOptions) => {
      const id = crypto.randomUUID()
      const item: ToastItem = { ...options, id, tone: options.tone ?? 'info' }
      setItems((list) => [...list.slice(-2), item])
      // Errors remain until dismissed (unless a caller gives an explicit timeout).
      // Actionable notifications never time out while the user is deciding.
      const duration = options.duration ?? (item.tone === 'error' ? null : DEFAULT_DURATION)
      if (!options.action && duration !== null && Number.isFinite(duration)) {
        timers.current.set(id, { timeout: null, remaining: duration, startedAt: 0, holds: new Set() })
        schedule(id)
      }
      return id
    },
    [schedule],
  )

  useEffect(() => {
    const visible = new Set(items.map((item) => item.id))
    for (const [id, timer] of timers.current) {
      if (!visible.has(id)) {
        if (timer.timeout !== null) window.clearTimeout(timer.timeout)
        timers.current.delete(id)
      }
    }
  }, [items])

  useEffect(() => {
    const map = timers.current
    return () => {
      map.forEach((timer) => {
        if (timer.timeout !== null) window.clearTimeout(timer.timeout)
      })
      map.clear()
    }
  }, [])

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss])

  const render = (tone: 'polite' | 'assertive') =>
    items
      .filter((t) => (tone === 'assertive' ? t.tone === 'error' : t.tone !== 'error'))
      .map((t) => {
        const Icon = ICONS[t.tone]
        return (
          <div
            key={t.id}
            className={`${styles.toast} ${styles[t.tone]}`}
            onMouseEnter={() => hold(t.id, 'pointer')}
            onMouseLeave={() => resume(t.id, 'pointer')}
            onFocusCapture={() => hold(t.id, 'focus')}
            onBlurCapture={(event) => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                resume(t.id, 'focus')
              }
            }}
          >
            <Icon size={20} aria-hidden="true" className={styles.icon} />
            <p className={styles.message}>{t.message}</p>
            {t.action && (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  t.action?.onClick()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className={styles.close} onClick={() => dismiss(t.id)} aria-label="알림 닫기">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )
      })

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={styles.region}>
        <div role="status" aria-live="polite" className={styles.stack}>
          {render('polite')}
        </div>
        <div role="alert" aria-live="assertive" className={styles.stack}>
          {render('assertive')}
        </div>
      </div>
    </ToastContext.Provider>
  )
}
