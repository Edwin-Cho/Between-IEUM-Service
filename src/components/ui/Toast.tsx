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

/**
 * 토스트 영역. 알림 영역(role=status / role=alert)은 항상 DOM 에 두어
 * 스크린 리더가 새 메시지를 놓치지 않게 합니다.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const timers = useRef(new Map<string, number>())

  const dismiss = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setItems((list) => list.filter((t) => t.id !== id))
  }, [])

  const show = useCallback(
    (options: ToastOptions) => {
      const id = crypto.randomUUID()
      const item: ToastItem = { ...options, id, tone: options.tone ?? 'info' }
      setItems((list) => [...list.slice(-2), item]) // 최대 3개
      if (!options.action) {
        timers.current.set(id, window.setTimeout(() => dismiss(id), options.duration ?? DEFAULT_DURATION))
      }
      return id
    },
    [dismiss],
  )

  useEffect(() => {
    const map = timers.current
    return () => map.forEach((timer) => window.clearTimeout(timer))
  }, [])

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss])

  const render = (tone: 'polite' | 'assertive') =>
    items
      .filter((t) => (tone === 'assertive' ? t.tone === 'error' : t.tone !== 'error'))
      .map((t) => {
        const Icon = ICONS[t.tone]
        return (
          <div key={t.id} className={`${styles.toast} ${styles[t.tone]}`}>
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
