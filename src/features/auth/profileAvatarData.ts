// Shared storage contract. The browser must first decode/crop/re-encode the
// user's chosen image. This verifier rejects original metadata, animation,
// oversized payloads and malformed containers before either adapter persists it.
export const AVATAR_BUCKET = 'avatars'
export const AVATAR_MAX_BYTES = 512 * 1024
export const AVATAR_MAX_EDGE = 512
const V4_FILE = /^avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const DATA_PREFIX = 'data:image/webp;base64,'

export function isRealAvatarOwner(userId: string): boolean {
  return userId.length === 36 && UUID.test(userId)
}

export function isAvatarPathForUser(path: unknown, userId: string): path is string {
  if (typeof path !== 'string' || !userId || userId.length > 128 || /[^A-Za-z0-9_-]/.test(userId)) return false
  const parts = path.split('/')
  return parts.length === 2 && parts[0] === userId && parts[1].length === 48 && V4_FILE.test(parts[1])
}

export function newAvatarPath(userId: string): string {
  const path = userId + '/avatar-' + crypto.randomUUID() + '.webp'
  if (!isAvatarPathForUser(path, userId)) throw new Error('사진 저장 경로가 올바르지 않아요.')
  return path
}

const tag = (bytes: Uint8Array, offset: number) =>
  String.fromCharCode(bytes[offset], bytes[offset+1], bytes[offset+2], bytes[offset+3])
const acceptableDimensions = (w: number, h: number) =>
  Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= AVATAR_MAX_EDGE && h <= AVATAR_MAX_EDGE

/** Container/header verification, not a replacement for browser image decoding. */
export function isStaticAvatarWebp(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 20 || bytes.byteLength > AVATAR_MAX_BYTES) return false
  if (tag(bytes,0) !== 'RIFF' || tag(bytes,8) !== 'WEBP') return false
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(4,true) + 8 !== bytes.length) return false
  let offset = 12
  let width = 0
  let height = 0
  let imageSeen = false
  let extended: { width:number; height:number; alpha:boolean } | null = null
  let alphaSeen = false
  while (offset + 8 <= bytes.length) {
    const chunk = tag(bytes,offset)
    const len = view.getUint32(offset+4,true)
    const p = offset+8
    const end = p+len
    const next = end+(len&1)
    if (next > bytes.length || end > bytes.length || ((len&1) !== 0 && bytes[end] !== 0)) return false
    if (chunk === 'VP8X') {
      if (extended || offset !== 12 || len !== 10) return false
      // Only the alpha flag is allowed (no EXIF, XMP, ICC, animation).
      if ((bytes[p] & ~0x10) !== 0 || bytes[p+1] || bytes[p+2] || bytes[p+3]) return false
      extended = {
        width: 1 + bytes[p+4] + (bytes[p+5]<<8) + (bytes[p+6]<<16),
        height: 1 + bytes[p+7] + (bytes[p+8]<<8) + (bytes[p+9]<<16),
        alpha: (bytes[p] & 0x10) !== 0,
      }
      if (!acceptableDimensions(extended.width, extended.height)) return false
    } else if (chunk === 'ALPH') {
      if (!extended?.alpha || alphaSeen || imageSeen || len < 1) return false
      alphaSeen = true
    } else if (chunk === 'VP8 ') {
      if (imageSeen || len < 10 || (bytes[p] & 1) !== 0 ||
          bytes[p+3] !== 0x9d || bytes[p+4] !== 0x01 || bytes[p+5] !== 0x2a) return false
      width = view.getUint16(p+6,true) & 0x3fff
      height = view.getUint16(p+8,true) & 0x3fff
      if (extended && extended.alpha !== alphaSeen) return false
      imageSeen = true
    } else if (chunk === 'VP8L') {
      if (imageSeen || alphaSeen || len < 5 || bytes[p] !== 0x2f) return false
      const bits = view.getUint32(p+1,true)
      if ((bits >>> 29) !== 0) return false
      width = 1 + (bits & 0x3fff)
      height = 1 + ((bits >>> 14) & 0x3fff)
      if (extended && extended.alpha !== (((bits >>> 28) & 1) !== 0)) return false
      imageSeen = true
    } else return false // Disallow metadata, animation and unneeded chunks.
    offset = next
  }
  return offset === bytes.length && imageSeen && acceptableDimensions(width,height) &&
    (!extended || (extended.width === width && extended.height === height))
}

export async function readAvatarBlob(blob: Blob): Promise<Uint8Array> {
  if (!(blob instanceof Blob) || blob.type !== 'image/webp' || blob.size > AVATAR_MAX_BYTES || blob.size < 20) {
    throw new Error('사진은 변환된 512KB 이하의 WebP 파일만 저장할 수 있어요.')
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  if (!isStaticAvatarWebp(bytes)) throw new Error('사진 형식이 올바르지 않거나 불필요한 정보가 포함되어 있어요.')
  return bytes
}

export function avatarMockDataUrl(bytes: Uint8Array): string {
  let raw = ''
  for (let i=0; i<bytes.length; i+=8192) raw += String.fromCharCode(...bytes.subarray(i,i+8192))
  return DATA_PREFIX + btoa(raw)
}

export function isAvatarMockDataUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith(DATA_PREFIX) ||
      value.length > DATA_PREFIX.length + 4 * Math.ceil(AVATAR_MAX_BYTES/3)) return false
  const encoded = value.slice(DATA_PREFIX.length)
  if (encoded.length === 0 || encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false
  try {
    const raw = atob(encoded)
    return isStaticAvatarWebp(Uint8Array.from(raw, (ch) => ch.charCodeAt(0)))
  } catch { return false }
}

/**
 * Chrome's fresh sRGB Canvas encoder may emit an ICCP chunk and set the VP8X
 * ICC flag. Remove that encoder-added colour profile from a NEW canvas output
 * (never call on an original upload); rebuild the RIFF size and require every
 * remaining chunk to pass the same strict static-avatar verifier.
 * No EXIF/XMP/animation is admitted, even alongside a valid ICC profile.
 */
export async function stripCanvasWebpColorProfile(blob: Blob): Promise<Blob> {
  const invalid = () => { throw new Error('저장용 WebP 사진에서 불필요한 정보를 제거하지 못했어요.') }
  if (blob.type !== 'image/webp' || blob.size < 20 || blob.size > AVATAR_MAX_BYTES) return invalid()
  const source = new Uint8Array(await blob.arrayBuffer())
  if (isStaticAvatarWebp(source)) return blob
  if (tag(source,0) !== 'RIFF' || tag(source,8) !== 'WEBP') return invalid()
  const view = new DataView(source.buffer)
  if (view.getUint32(4,true)+8 !== source.length) return invalid()

  // Only an extended static image explicitly declaring a colour profile is
  // eligible. Preserve the alpha flag if present and reject all other flags.
  if (tag(source,12) !== 'VP8X' || view.getUint32(16,true) !== 10 ||
      source.length < 30 || (source[20] & 0x20) === 0 || (source[20] & ~0x30) !== 0) return invalid()

  const chunks: Uint8Array<ArrayBuffer>[] = []
  let removed = false
  let total = 12
  for (let offset = 12; offset+8 <= source.length;) {
    const size = view.getUint32(offset+4,true)
    const start = offset+8
    const end = start+size
    const next = end+(size&1)
    if (next > source.length || ((size&1) !== 0 && source[end] !== 0)) return invalid()
    if (tag(source,offset) === 'ICCP') {
      // ICCP follows the 10-byte VP8X header. Require an actual bounded RGB ICC
      // container (not an arbitrary chunk masquerading as browser metadata).
      if (removed || offset !== 30 || size < 128 || size > 64*1024 ||
          view.getUint32(start,false) !== size || tag(source,start+16) !== 'RGB ' ||
          tag(source,start+36) !== 'acsp') return invalid()
      removed = true
    } else {
      const chunk = source.slice(offset,next)
      if (offset === 12) chunk[8] &= ~0x20
      chunks.push(chunk)
      total += chunk.length
    }
    offset = next
    if (offset === source.length) break
    if (offset+8 > source.length) return invalid()
  }
  if (!removed) return invalid()
  const clean = new Uint8Array(total)
  clean.set(source.subarray(0,12))
  let offset = 12
  for (const chunk of chunks) { clean.set(chunk,offset); offset += chunk.length }
  new DataView(clean.buffer).setUint32(4,total-8,true)
  if (!isStaticAvatarWebp(clean)) return invalid()
  return new Blob([clean],{type:'image/webp'})
}
