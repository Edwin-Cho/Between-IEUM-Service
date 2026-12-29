import { prepareStaticPhoto } from '../auth/avatarImage'
import { isStaticWebp } from '../../../supabase/functions/_shared/staticWebp'
import { avatarMockDataUrl, isBoundedMockWebpUrl } from '../auth/profileAvatarData'

export const MENU_PHOTO_MAX_BYTES = 512 * 1024
export const isStaticMenuPhotoWebp = (bytes: Uint8Array) => isStaticWebp(bytes, 512, 384)
export const MENU_PHOTO_BUCKET = 'meeting-menu-photos'
export const prepareMenuPhoto = (file: Blob) => prepareStaticPhoto(file, 512, 384)
const segment = /^[A-Za-z0-9_-]{1,128}$/
const v4 = /^menu-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$/
export function isMenuPhotoPath(path: unknown, host: string, meeting: string): path is string {
  if (typeof path !== 'string' || !segment.test(host) || !segment.test(meeting)) return false
  const parts = path.split('/')
  return parts.length === 3 && parts[0] === host && parts[1] === meeting && parts[2].length === 46 && v4.test(parts[2])
}
export function newMenuPhotoPath(host: string, meeting: string): string {
  const path = host + '/' + meeting + '/menu-' + crypto.randomUUID() + '.webp'
  if (!isMenuPhotoPath(path, host, meeting)) throw new Error('메뉴 사진 저장 경로가 올바르지 않아요.')
  return path
}
export async function readMenuPhoto(blob: Blob): Promise<Uint8Array> {
  if (!(blob instanceof Blob) || blob.type !== 'image/webp' || blob.size > MENU_PHOTO_MAX_BYTES || blob.size < 20) {
    throw new Error('메뉴 사진을 다시 선택해 주세요. 변환된 WebP 사진만 저장할 수 있어요.')
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (!isStaticMenuPhotoWebp(bytes)) throw new Error('유효한 512×384 정적 메뉴 사진이 아니에요.')
  return bytes
}
export const menuPhotoMockUrl = avatarMockDataUrl
export function isMenuPhotoMockUrl(url: unknown): url is string {
  return isBoundedMockWebpUrl(url, isStaticMenuPhotoWebp)
}
export function menuNameValue(name: string | null): string | null {
  if (name === null || name === '') return null
  if (typeof name !== 'string') throw new Error('메뉴 이름이 올바르지 않아요.')
  const text = name.trim()
  if ([...text].length > 60 || /[\p{Cc}]/u.test(text)) throw new Error('메뉴 이름은 줄바꿈 없이 60자 이하로 적어 주세요.')
  return text || null
}
