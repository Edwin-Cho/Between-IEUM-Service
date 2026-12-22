import { useId, type ReactNode } from 'react'
import styles from './Field.module.css'

export interface FieldProps {
  label: string
  required?: boolean
  /** 입력 형식·도움말 */
  hint?: string
  /** 오류 문구 — 있으면 aria-invalid 와 함께 표시 */
  error?: string
  /** 레이블을 화면에서 숨김 (스크린 리더에는 읽힘) */
  hideLabel?: boolean
  className?: string
}

interface ControlA11y {
  id: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
  'aria-required': true | undefined
}

/** Input/Select/Textarea 공통 레이블·도움말·오류 래퍼 (내부용) */
export function Field({
  id: idProp,
  label,
  required,
  hint,
  error,
  hideLabel,
  className,
  children,
}: FieldProps & { id?: string; children: (a11y: ControlA11y) => ReactNode }) {
  const autoId = useId()
  const id = idProp ?? autoId
  const hintId = hint ? `${id}-hint` : undefined
  const errorId = error ? `${id}-error` : undefined
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined

  return (
    <div className={[styles.field, className ?? ''].filter(Boolean).join(' ')}>
      <label htmlFor={id} className={hideLabel ? 'visually-hidden' : styles.label}>
        {label}
        {required && (
          <>
            <span className={styles.required} aria-hidden="true">
              {' '}
              *
            </span>
            <span className="visually-hidden"> (필수)</span>
          </>
        )}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': describedBy,
        'aria-required': required ? true : undefined,
      })}
      {hint && (
        <p id={hintId} className={styles.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className={styles.error}>
          {error}
        </p>
      )}
    </div>
  )
}
