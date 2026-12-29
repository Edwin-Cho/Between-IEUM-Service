import { useId, useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import styles from './Modal.module.css'

export interface ModalProps {
  open: boolean
  onClose: () => void
  title: string
  description?: string
  children?: ReactNode
  footer?: ReactNode
  /** 열릴 때 먼저 포커스할 요소 — 파괴적 확인 창에서는 안전한 버튼 */
  initialFocusRef?: RefObject<HTMLElement | null>
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusableItems(dialog: HTMLDialogElement) {
  return Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((element) =>
    element.tabIndex >= 0 && !element.closest('[hidden], [inert]') &&
    !element.matches(':disabled') && element.getClientRects().length > 0 &&
    getComputedStyle(element).visibility !== 'hidden',
  )
}

let modalLocks = 0
let previousOverflow = ''

/** Native modal dialog blocks background interaction even for assistive tech; lock body scroll as well. */
function lockScroll() {
  if (modalLocks++ === 0) {
    previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  return () => {
    if (--modalLocks === 0) document.body.style.overflow = previousOverflow
  }
}

function outsideDialog(event: PointerEvent<HTMLDialogElement> | MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const rect = event.currentTarget.getBoundingClientRect()
  return event.clientX < rect.left || event.clientX > rect.right ||
    event.clientY < rect.top || event.clientY > rect.bottom
}

/** Immediate native modal: initial focus, Tab wrapping, Escape and focus/scroll restoration. */
export function Modal({ open, onClose, title, description, children, footer, initialFocusRef }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const outsideStart = useRef(false)
  const titleId = useId()
  const descriptionId = useId()

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!open || !dialog) return
    const previous = document.activeElement as HTMLElement | null
    dialog.showModal()
    const unlock = lockScroll()
    const items = focusableItems(dialog)
    const requested = initialFocusRef?.current
    ;(requested && items.includes(requested) ? requested : items[0] ?? dialog).focus({ preventScroll: true })

    return () => {
      if (dialog.open) dialog.close()
      unlock()
      if (previous?.isConnected && !previous.matches(':disabled') && previous.getClientRects().length > 0) {
        previous.focus({ preventScroll: true })
      }
    }
  }, [open, initialFocusRef])

  if (!open) return null

  return createPortal(
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        onCancel={(event) => {
          // The caller can veto dismissal during an actual pending save/delete.
          event.preventDefault()
          onClose()
        }}
        onPointerDown={(event) => { outsideStart.current = outsideDialog(event) }}
        onClick={(event) => {
          if (outsideStart.current && outsideDialog(event)) onClose()
          outsideStart.current = false
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return
          const items = focusableItems(event.currentTarget)
          const first = items[0]
          const last = items[items.length - 1]
          if (!first || !last) {
            event.preventDefault()
            return
          }
          const active = document.activeElement
          if (event.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && (active === last || !items.includes(active as HTMLElement))) {
            event.preventDefault()
            first.focus()
          }
        }}
      >
        <div className={styles.header}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button type="button" className={styles.close} onClick={onClose} aria-label="닫기">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {description && (
          <p id={descriptionId} className={styles.description}>
            {description}
          </p>
        )}
        {children && <div className={styles.body}>{children}</div>}
        {footer && <div className={styles.footer}>{footer}</div>}
      </dialog>,
    document.body,
  )
}
