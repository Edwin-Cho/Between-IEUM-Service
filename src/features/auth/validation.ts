export type FieldErrors<K extends string> = Partial<Record<K, string>>

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const NICKNAME_MAX = 30
export const BIO_MAX = 300
export const PASSWORD_MIN = 6

function validateEmail(email: string): string | undefined {
  const trimmed = email.trim()
  if (!trimmed) return '이메일을 입력해 주세요.'
  if (!EMAIL_REGEX.test(trimmed)) return '이메일 형식이 올바르지 않아요. 예: name@example.com'
  return undefined
}

function validatePassword(password: string): string | undefined {
  if (!password) return '비밀번호를 입력해 주세요.'
  if (password.length < PASSWORD_MIN) return `비밀번호는 ${PASSWORD_MIN}자 이상이어야 해요.`
  return undefined
}

function validateNickname(nickname: string): string | undefined {
  const trimmed = nickname.trim()
  if (!trimmed) return '닉네임을 입력해 주세요.'
  if (trimmed.length > NICKNAME_MAX) return `닉네임은 ${NICKNAME_MAX}자 이내로 입력해 주세요.`
  return undefined
}

function pickErrors<K extends string>(raw: Record<K, string | undefined>): FieldErrors<K> {
  const cleaned: FieldErrors<K> = {}
  for (const key of Object.keys(raw) as K[]) {
    if (raw[key]) cleaned[key] = raw[key]
  }
  return cleaned
}

export type LoginField = 'email' | 'password'
export function validateLogin(values: Record<LoginField, string>): FieldErrors<LoginField> {
  return pickErrors({
    email: validateEmail(values.email),
    password: validatePassword(values.password),
  })
}

export type SignupField = 'nickname' | 'email' | 'password'
export function validateSignup(values: Record<SignupField, string>): FieldErrors<SignupField> {
  return pickErrors({
    nickname: validateNickname(values.nickname),
    email: validateEmail(values.email),
    password: validatePassword(values.password),
  })
}

export type ProfileField = 'nickname' | 'bio'
export function validateProfile(values: Record<ProfileField, string>): FieldErrors<ProfileField> {
  return pickErrors({
    nickname: validateNickname(values.nickname),
    bio: values.bio.length > BIO_MAX ? `소개는 ${BIO_MAX}자 이내로 입력해 주세요.` : undefined,
  })
}

/** 화면 순서 기준 첫 번째 오류 입력창으로 포커스를 이동합니다. */
export function focusFirstError<K extends string>(errors: FieldErrors<K>, order: [K, string][]): void {
  const firstTarget = order.find(([key]) => errors[key])
  if (firstTarget) document.getElementById(firstTarget[1])?.focus()
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
