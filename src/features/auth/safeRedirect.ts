/**
 * 로그인 후 복귀할 redirect 파라미터가 같은 출처의 안전한 내부 경로인지 검증합니다.
 * 외부 도메인, 프로토콜 상대 경로(//), 역슬래시, 스킴(javascript: 등)은 차단합니다.
 */
export function getSafeRedirect(value: string | null | undefined): string | null {
  if (!value) return null
  if (!value.startsWith('/') || value.startsWith('//')) return null
  if (value.includes('\\')) return null
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null
  if ([...value].some((char) => char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) return null

  try {
    const parsed = new URL(value, window.location.origin)
    if (parsed.origin !== window.location.origin) return null
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) return null
    return `${parsed.pathname}${parsed.search}${parsed.hash}`
  } catch {
    return null
  }
}
