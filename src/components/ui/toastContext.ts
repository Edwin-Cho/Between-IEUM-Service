import { createContext, useContext } from 'react'

export type ToastTone = 'success' | 'info' | 'error'

export interface ToastOptions {
  message: string
  /** success·info 는 role=status, error 는 role=alert (기본 info) */
  tone?: ToastTone
  /** 확인·재시도 같은 행동 — 있으면 자동으로 사라지지 않음 */
  action?: { label: string; onClick: () => void }
  /** 자동으로 사라지기까지(ms). 성공·안내 기본 4000, 오류 기본 유지, action 이 있으면 무시 */
  duration?: number
}

export interface ToastApi {
  /** 토스트를 띄우고 id 를 반환 */
  show: (options: ToastOptions) => string
  dismiss: (id: string) => void
}

export const ToastContext = createContext<ToastApi | null>(null)

/** Layout 의 ToastProvider 아래 어디서나 사용 */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast 는 ToastProvider 안에서만 사용할 수 있어요.')
  return api
}
