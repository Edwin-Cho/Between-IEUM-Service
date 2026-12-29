// Portable structural validator shared by browser adapters and Edge ingestion.
export const tag = (bytes: Uint8Array, offset: number) =>
  String.fromCharCode(bytes[offset], bytes[offset+1], bytes[offset+2], bytes[offset+3])
const acceptableDimensions = (w: number, h: number) =>
  Number.isInteger(w) && Number.isInteger(h) && w > 0 && h > 0 && w <= 512 && h <= 512

/** Container/header verification, not a replacement for browser image decoding. */
export function isStaticWebp(bytes: Uint8Array, exactWidth?: number, exactHeight?: number): boolean {
  if (bytes.byteLength < 20 || bytes.byteLength > (512 * 1024)) return false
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
      if (exactWidth) {
        const partition = (bytes[p] | bytes[p+1]<<8 | bytes[p+2]<<16) >>> 5
        if (!partition || 10 + partition > len) return false
      }
      width = view.getUint16(p+6,true) & 0x3fff
      height = view.getUint16(p+8,true) & 0x3fff
      if (extended && extended.alpha !== alphaSeen) return false
      imageSeen = true
    } else if (chunk === 'VP8L') {
      if (imageSeen || alphaSeen || len < 5 || bytes[p] !== 0x2f) return false
      if (exactWidth && len <= 5) return false // frame header without pixel stream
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
    (!exactWidth || (width === exactWidth && height === exactHeight)) &&
    (!extended || (extended.width === width && extended.height === height))
}
