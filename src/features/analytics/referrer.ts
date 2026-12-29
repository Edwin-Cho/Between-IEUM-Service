/** Retain attribution origin only; never keep a location/search query or a private URL path. */
export function safeReferrerOrigin(referrer: string): string | null {
  if (!referrer) return null
  try {
    const url = new URL(referrer)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.origin : null
  } catch {
    return null
  }
}
