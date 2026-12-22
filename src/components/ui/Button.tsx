import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router-dom'
import styles from './Button.module.css'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'
export type ButtonSize = 'md' | 'sm'

interface CommonProps {
  variant?: ButtonVariant
  /** sm 도 최소 터치 높이 44px 는 유지하고 글자·여백만 줄입니다 */
  size?: ButtonSize
  fullWidth?: boolean
  /** 문구 앞 아이콘 (lucide-react 아이콘 등, 장식용) */
  icon?: ReactNode
}

export interface ButtonProps extends CommonProps, ButtonHTMLAttributes<HTMLButtonElement> {
  /** 제출 중: 버튼을 막고 진행 상태를 알림 */
  loading?: boolean
  /** loading 동안 보여 줄 문구 (기본: 원래 문구 유지) */
  loadingText?: string
}

function classNames(variant: ButtonVariant, size: ButtonSize, fullWidth: boolean, extra?: string) {
  return [styles.button, styles[variant], styles[size], fullWidth ? styles.fullWidth : '', extra ?? '']
    .filter(Boolean)
    .join(' ')
}

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  icon,
  loading = false,
  loadingText,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={classNames(variant, size, fullWidth, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading ? <span className={styles.spinner} aria-hidden="true" /> : icon}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  )
}

export interface ButtonLinkProps extends CommonProps, Omit<LinkProps, 'className'> {
  className?: string
}

/** 페이지 이동용 — 버튼 모양의 react-router Link */
export function ButtonLink({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  icon,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link {...rest} className={classNames(variant, size, fullWidth, className)}>
      {icon}
      <span>{children}</span>
    </Link>
  )
}
