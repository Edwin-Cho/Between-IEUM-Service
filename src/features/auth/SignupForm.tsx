import { useState, type FormEvent } from 'react'
import { Button, Input } from '../../components/ui'
import { repositories } from '../../services'
import type { AuthUser } from '../../types/domain'
import {
  NICKNAME_MAX,
  errorMessage,
  focusFirstError,
  validateSignup,
  type FieldErrors,
  type SignupField,
} from './validation'
import styles from './auth.module.css'

interface SignupFormProps {
  onAuthenticated: (user: AuthUser) => void
}

const SIGNUP_FIELD_ORDER: [SignupField, string][] = [
  ['nickname', 'signup-nickname'],
  ['email', 'signup-email'],
  ['password', 'signup-password'],
]

export function SignupForm({ onAuthenticated }: SignupFormProps) {
  const [formValues, setFormValues] = useState<Record<SignupField, string>>({
    nickname: '',
    email: '',
    password: '',
  })
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<SignupField>>({})
  const [submitError, setSubmitError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleChange = (field: SignupField, nextValue: string) => {
    setSubmitError('')
    setFormValues((prev) => ({ ...prev, [field]: nextValue }))
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }))
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    const validationErrors = validateSignup(formValues)
    setFieldErrors(validationErrors)
    setSubmitError('')
    if (Object.keys(validationErrors).length > 0) {
      focusFirstError(validationErrors, SIGNUP_FIELD_ORDER)
      return
    }

    setIsSubmitting(true)
    try {
      const user = await repositories.auth.signUp(
        formValues.email.trim(),
        formValues.password,
        formValues.nickname.trim(),
      )
      onAuthenticated(user)
    } catch (error) {
      setSubmitError(errorMessage(error, '회원가입을 완료하지 못했어요. 잠시 후 다시 시도해 주세요.'))
      setIsSubmitting(false)
    }
  }

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit} aria-label="회원가입">
      {submitError && (
        <p role="alert" className={styles.formError}>
          {submitError}
        </p>
      )}
      <Input
        id="signup-nickname"
        label="닉네임"
        autoComplete="nickname"
        maxLength={NICKNAME_MAX}
        value={formValues.nickname}
        error={fieldErrors.nickname}
        onChange={(e) => handleChange('nickname', e.target.value)}
      />
      <Input
        id="signup-email"
        label="이메일"
        type="email"
        autoComplete="email"
        inputMode="email"
        value={formValues.email}
        error={fieldErrors.email}
        onChange={(e) => handleChange('email', e.target.value)}
      />
      <Input
        id="signup-password"
        label="비밀번호"
        type={showPassword ? 'text' : 'password'}
        autoComplete="new-password"
        hint="6자 이상 입력해 주세요."
        value={formValues.password}
        error={fieldErrors.password}
        onChange={(e) => handleChange('password', e.target.value)}
      />
      <label className={styles.passwordToggle}>
        <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
        비밀번호 표시
      </label>
      <Button type="submit" fullWidth loading={isSubmitting} loadingText="가입 중…">
        회원가입
      </Button>
    </form>
  )
}
