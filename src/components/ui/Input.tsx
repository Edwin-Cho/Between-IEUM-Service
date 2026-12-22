import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'
import { ChevronDown } from 'lucide-react'
import { Field, type FieldProps } from './Field'
import styles from './Field.module.css'

export type InputProps = FieldProps &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'required'> & {
    /** 입력 앞 장식 아이콘 (예: <Search size={17} />) — 스크린 리더에는 숨김 */
    leadingIcon?: ReactNode
  }

/** 레이블·도움말·오류가 연결된 한 줄 입력 */
export function Input({ label, required, hint, error, hideLabel, className, id, leadingIcon, ...rest }: InputProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      {(a11y) =>
        leadingIcon ? (
          <div className={styles.inputWrap}>
            <span className={styles.leadingIcon} aria-hidden="true">
              {leadingIcon}
            </span>
            <input
              {...rest}
              {...a11y}
              required={required}
              className={`${styles.control} ${styles.withLeadingIcon}`}
            />
          </div>
        ) : (
          <input {...rest} {...a11y} required={required} className={styles.control} />
        )
      }
    </Field>
  )
}

export interface SelectOption {
  value: string
  label: string
}

export type SelectProps = FieldProps &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'required'> & {
    options: SelectOption[]
    /** 맨 위 "전체" 같은 기본 선택지 (value 는 '') */
    placeholderOption?: string
  }

export function Select({
  label,
  required,
  hint,
  error,
  hideLabel,
  className,
  id,
  options,
  placeholderOption,
  ...rest
}: SelectProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      {(a11y) => (
        <div className={styles.selectWrap}>
          <select {...rest} {...a11y} required={required} className={`${styles.control} ${styles.select}`}>
            {placeholderOption !== undefined && <option value="">{placeholderOption}</option>}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <ChevronDown size={16} strokeWidth={2} aria-hidden="true" focusable="false" className={styles.selectIcon} />
        </div>
      )}
    </Field>
  )
}

export type TextareaProps = FieldProps & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'required'>

export function Textarea({ label, required, hint, error, hideLabel, className, id, ...rest }: TextareaProps) {
  return (
    <Field id={id} label={label} required={required} hint={hint} error={error} hideLabel={hideLabel} className={className}>
      {(a11y) => <textarea {...rest} {...a11y} required={required} className={`${styles.control} ${styles.textarea}`} />}
    </Field>
  )
}
