import type { DataSourceMode, MenuCategory } from '../../types/domain'

const studio = (name: string) => '/demo-media/studio/' + name + '.webp'
const food = (name: string) => '/demo-media/food/' + name + '.webp'

// Optional mock-mode gallery; never a replacement for the original brand artwork.
// These examples are not photos of members, actual meetups or businesses.
export const STORY_PHOTOS = [
  ...['01','02','03','04'].map(n => ({ src: studio('brunch-' + n), label: '브런치를 함께하는 낮 모임' })),
  ...['01','02','03'].map(n => ({ src: studio('meetup-' + n), label: '저녁 식탁에 둘러앉은 모임' })),
  ...['01','02','03','04'].map(n => ({ src: studio('hero-clean-' + n), label: '창가에서 함께하는 식사' })),
] as const

const seedMeetings = new Map<string, readonly [MenuCategory, string, string]>([
  ['meeting-1', ['삼겹살', food('samgyeopsal'), '구운 삼겹살']],
  ['meeting-2', ['닭갈비', studio('hero-clean-02'), '점심 모임 분위기']],
  ['meeting-3', ['전골', studio('meetup-03'), '저녁 모임 분위기']],
  ['meeting-4', ['보쌈', studio('meetup-01'), '식사 모임 분위기']],
  ['meeting-5', ['일식', food('nigiri'), '모둠 초밥']],
  ['meeting-6', ['중식', studio('meetup-02'), '식사 모임 분위기']],
  ['meeting-7', ['양식', food('cream-pasta'), '크림 파스타']],
  ['meeting-8', ['삼겹살', food('samgyeopsal'), '구운 삼겹살']],
])

export function seedMeetingPhoto(mode: DataSourceMode, id: string, category: MenuCategory) {
  if (mode !== 'mock') return null
  const row = seedMeetings.get(id)
  return row && row[0] === category ? { src: row[1], label: row[2] } : null
}

// Explicit fixture IDs; an arbitrary provider's id must never derive an image path.
const sampleVenues = new Map([
  ['sample-gn-1',1], ['sample-gn-2',3], ['sample-gn-3',2],
  ['sample-ss-1',4], ['sample-ss-2',2], ['sample-ss-3',1],
  ['sample-ej-1',3], ['sample-ej-2',1], ['sample-ej-3',4],
  ['sample-hd-1',2], ['sample-hd-2',4], ['sample-hd-3',3],
  ['sample-sc-1',4], ['sample-sc-2',3], ['sample-sc-3',2],
])
export function sampleVenuePhoto(mode: DataSourceMode, usingSample: boolean, id: string) {
  const n = mode === 'mock' && usingSample ? sampleVenues.get(id) : undefined
  return n ? studio('venue-0' + n) : null
}
