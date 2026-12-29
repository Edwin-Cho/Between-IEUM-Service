import { stripCanvasWebpColorProfile } from './profileAvatarData'

export const AVATAR_SIZE = 256
export const AVATAR_MAX_INPUT_BYTES = 10 * 1024 * 1024
export const AVATAR_MAX_OUTPUT_BYTES = 512 * 1024
const MAX_EDGE = 8192
const MAX_PIXELS = 20_000_000
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

type ImageSize = { width: number; height: number }

function textAt(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function validSize(width: number, height: number): ImageSize {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
      width > MAX_EDGE || height > MAX_EDGE || width * height > MAX_PIXELS) {
    throw new Error(`선택한 사진은 ${width.toLocaleString('ko-KR')} × ${height.toLocaleString('ko-KR')}픽셀이에요. 가로·세로 각각 8,192픽셀 이하, 전체 2,000만 픽셀 이하로 줄여 주세요.`)
  }
  return { width, height }
}

function invalid(): never {
  throw new Error('파일을 정상적인 사진으로 읽을 수 없어요. JPG, PNG 또는 정적인 WebP 사진을 선택해 주세요.')
}

function rejectAnimation(): never {
  throw new Error('움직이는 사진은 사용할 수 없어요. 정적인 사진을 선택해 주세요.')
}

function pngSize(bytes: Uint8Array, view: DataView): ImageSize {
  if (bytes.length < 33 || bytes[0] !== 137 || textAt(bytes, 1, 3) !== 'PNG' ||
      bytes[4] !== 13 || bytes[5] !== 10 || bytes[6] !== 26 || bytes[7] !== 10 ||
      view.getUint32(8) !== 13 || textAt(bytes, 12, 4) !== 'IHDR') return invalid()
  const size = validSize(view.getUint32(16), view.getUint32(20))
  let pos = 8
  let hasData = false
  while (pos + 12 <= bytes.length) {
    const length = view.getUint32(pos)
    const kind = textAt(bytes, pos + 4, 4)
    const next = pos + 12 + length
    if (next > bytes.length) return invalid()
    if (kind === 'acTL' || kind === 'fcTL' || kind === 'fdAT') rejectAnimation()
    if (kind === 'IDAT') hasData = true
    if (kind === 'IEND') return hasData && length === 0 && next === bytes.length ? size : invalid()
    pos = next
  }
  return invalid()
}

const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])
function jpegSize(bytes: Uint8Array, view: DataView): ImageSize {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return invalid()
  let pos = 2
  while (pos + 4 <= bytes.length) {
    if (bytes[pos++] !== 0xff) return invalid()
    while (bytes[pos] === 0xff) pos++
    const marker = bytes[pos++]
    if (pos + 2 > bytes.length || marker === 0xd9 || marker === 0xda || marker === 0x00) return invalid()
    const length = view.getUint16(pos)
    if (length < 2 || pos + length > bytes.length) return invalid()
    if (SOF.has(marker)) {
      if (length < 8) return invalid()
      return validSize(view.getUint16(pos + 5), view.getUint16(pos + 3))
    }
    pos += length
  }
  return invalid()
}

function webpSize(bytes: Uint8Array, view: DataView): ImageSize {
  if (bytes.length < 20 || textAt(bytes, 0, 4) !== 'RIFF' || textAt(bytes, 8, 4) !== 'WEBP' ||
      view.getUint32(4, true) + 8 !== bytes.length) return invalid()
  let pos = 12
  let extended: ImageSize | null = null
  let frame: ImageSize | null = null
  while (pos + 8 <= bytes.length) {
    const kind = textAt(bytes, pos, 4)
    const length = view.getUint32(pos + 4, true)
    const start = pos + 8
    const next = start + length + (length & 1)
    if (next > bytes.length) return invalid()
    if (kind === 'ANIM' || kind === 'ANMF') rejectAnimation()
    if (kind === 'VP8X') {
      if (length !== 10 || extended) return invalid()
      if (bytes[start] & 2) rejectAnimation()
      const size24 = (at: number) => 1 + bytes[at] + (bytes[at + 1] << 8) + (bytes[at + 2] << 16)
      extended = validSize(size24(start + 4), size24(start + 7))
    }
    if (kind === 'VP8 ') {
      if (length < 10 || frame || bytes[start + 3] !== 0x9d ||
          bytes[start + 4] !== 1 || bytes[start + 5] !== 0x2a) return invalid()
      frame = validSize(view.getUint16(start + 6, true) & 0x3fff, view.getUint16(start + 8, true) & 0x3fff)
    }
    if (kind === 'VP8L') {
      if (length < 5 || frame || bytes[start] !== 0x2f) return invalid()
      const bits = view.getUint32(start + 1, true)
      frame = validSize((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1)
    }
    pos = next
  }
  if (pos !== bytes.length || !frame ||
      (extended && (extended.width !== frame.width || extended.height !== frame.height))) return invalid()
  return frame
}

/** Inspect signature, image header dimensions and animation before allocating a decoded bitmap. */
export async function inspectAvatarInput(file: Blob): Promise<ImageSize> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('JPG, PNG, WebP 사진만 선택할 수 있어요.')
  }
  if (!file.size) throw new Error('선택한 사진 파일이 비어 있어요. 원본 사진을 다시 선택해 주세요.')
  if (file.size > AVATAR_MAX_INPUT_BYTES) {
    throw new Error(`선택한 사진은 ${file.size.toLocaleString('ko-KR')}바이트로 최대 10 MiB(10,485,760바이트)를 넘었어요. 사진을 줄인 후 다시 선택해 주세요.`)
  }
  const buffer = await file.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  if (file.type === 'image/png') return pngSize(bytes, view)
  if (file.type === 'image/jpeg') return jpegSize(bytes, view)
  return webpSize(bytes, view)
}

interface DecodedImage extends ImageSize {
  source: CanvasImageSource
  release(): void
}

async function decode(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() }
    } catch {
      // Some browsers support an image through HTMLImageElement but not ImageBitmap.
    }
  }
  const url = URL.createObjectURL(file)
  const img = new Image()
  try {
    img.src = url
    await img.decode()
    return {
      source: img, width: img.naturalWidth, height: img.naturalHeight,
      release: () => { URL.revokeObjectURL(url); img.removeAttribute('src') },
    }
  } catch {
    URL.revokeObjectURL(url)
    img.removeAttribute('src')
    return invalid()
  }
}

/** Decode, square center-crop and re-encode only raster pixels, never the original/exif data. */
export async function prepareAvatarImage(file: Blob): Promise<Blob> {
  return prepareStaticPhoto(file, AVATAR_SIZE, AVATAR_SIZE)
}

export async function prepareStaticPhoto(file: Blob, outWidth: number, outHeight: number): Promise<Blob> {
  const header = await inspectAvatarInput(file)
  const image = await decode(file)
  try {
    const { width, height } = validSize(image.width, image.height)
    // EXIF orientation can rotate the dimensions. Reject any other decoder/header mismatch.
    if (!((width === header.width && height === header.height) ||
          (width === header.height && height === header.width))) return invalid()

    const canvas = document.createElement('canvas')
    canvas.width = outWidth
    canvas.height = outHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('사진을 편집할 수 없는 브라우저예요.')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    const scale = Math.min(width / outWidth, height / outHeight)
    const sw = outWidth * scale, sh = outHeight * scale
    ctx.drawImage(image.source, (width - sw) / 2, (height - sh) / 2, sw, sh, 0, 0, outWidth, outHeight)

    for (const quality of [0.9, 0.75, 0.6, 0.45]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
      if (!blob || blob.type !== 'image/webp') {
        throw new Error('이 브라우저는 저장용 WebP 사진을 만들 수 없어요. 다른 최신 브라우저에서 시도해 주세요.')
      }
      if (blob.size <= AVATAR_MAX_OUTPUT_BYTES) return stripCanvasWebpColorProfile(blob)
    }
    throw new Error('저장할 사진 용량을 줄이지 못했어요. 다른 사진을 골라 주세요.')
  } finally {
    image.release()
  }
}
