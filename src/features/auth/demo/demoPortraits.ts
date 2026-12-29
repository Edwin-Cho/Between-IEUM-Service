// Catalog of bundled, generated examples. Members choose a sample; no member ID
// or externally supplied URL is ever used to construct a file path.
export const DEMO_PORTRAITS = Array.from({ length: 24 }, (_, index) => {
  const number = String(index + 1).padStart(2, '0')
  return { number, url: `/demo-media/portraits/profile-${number}.webp` }
})

const seedHosts = new Map([
  ['user-jiwoo', DEMO_PORTRAITS[0].url],
  ['user-minho', DEMO_PORTRAITS[1].url],
  ['user-seoyeon', DEMO_PORTRAITS[2].url],
  ['user-hyun', DEMO_PORTRAITS[3].url],
])

/** Called only for mock profile reads. Explicit removal writes null; seed rows
 * have no avatar fields. A removed or rejected photo must stay an initial. */
export function demoHostPortrait(profile: { id: string; avatarPath?: string | null; avatarUrl?: string | null }) {
  return profile.avatarPath === undefined && profile.avatarUrl === undefined
    ? seedHosts.get(profile.id) ?? null
    : null
}

export async function loadDemoPortrait(number: string): Promise<Blob> {
  const sample = DEMO_PORTRAITS.find((entry) => entry.number === number)
  if (!sample) throw new Error('목록에서 예시 사진을 골라 주세요.')
  const response = await fetch(sample.url, { mode: 'same-origin', credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error('예시 사진을 불러오지 못했어요. 다시 골라 주세요.')
  return response.blob()
}
