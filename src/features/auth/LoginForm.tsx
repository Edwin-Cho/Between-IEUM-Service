import { useState, type FormEvent } from 'react'
import { Button, Input, type ButtonVariant } from '../../components/ui'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'
import { errorMessage, focusFirstError, validateLogin, type FieldErrors, type LoginField } from './validation'
import styles from './auth.module.css'

interface LoginFormProps {
  onAuthenticated: (user: AuthUser) => void
  submitVariant?: ButtonVariant
}

const LOGIN_FIELD_ORDER: [LoginField, string][] = [
  ['email', 'login-email'],
  ['password', 'login-password'],
]

export function LoginForm({ onAuthenticated, submitVariant = 'primary' }: LoginFormProps) {
  const [formValues, setFormValues] = useState<Record<LoginField, string>>({ email: '', password: '' })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<LoginField>>({})
  const [submitError, setSubmitError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleChange = (field: LoginField, nextValue: string) => {
    setSubmitError('')
    setFormValues((prev) => ({ ...prev, [field]: nextValue }))
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    const validationErrors = validateLogin(formValues)
    setFieldErrors(validationErrors)
    setSubmitError('')
    if (Object.keys(validationErrors).length > 0) {
      focusFirstError(validationErrors, LOGIN_FIELD_ORDER)
      return
    }

    setIsSubmitting(true)
    try {
      const user = await repositories.auth.signIn(formValues.email.trim(), formValues.password)
      onAuthenticated(user)
    } catch (error) {
      setSubmitError(errorMessage(error, '로그인에 실패했어요. 입력 정보를 확인한 뒤 다시 시도해 주세요.'))
      setIsSubmitting(false)
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit} aria-label="로그인">
      {submitError && (
        <p role="alert" className={styles.formError}>
          {submitError}
        </p>
      )}
      <Input
        id="login-email"
        label="이메일"
        type="email"
        autoComplete="email"
        inputMode="email"
        value={formValues.email}
        error={fieldErrors.email}
        onChange={(e) => handleChange('email', e.target.value)}
      />
      <Input
        id="login-password"
        label="비밀번호"
        type={showPassword ? 'text' : 'password'}
        autoComplete="current-password"
        value={formValues.password}
        error={fieldErrors.password}
        onChange={(e) => handleChange('password', e.target.value)}
      />
      <label className={styles.passwordToggle}>
        <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
        비밀번호 표시
      </label>
      <Button type="submit" variant={submitVariant} fullWidth loading={isSubmitting} loadingText="로그인 중…">
        로그인
      </Button>
    </form>
  )
}
