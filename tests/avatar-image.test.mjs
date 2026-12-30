import test from 'node:test'
import assert from 'node:assert/strict'
import { AVATAR_MAX_INPUT_BYTES, inspectAvatarInput } from '../src/features/auth/avatarImage.ts'

function makePngHeader(width = 256, height = 128, animation = false) {
  const signature = Buffer.from([137,80,78,71,13,10,26,10])
  // Header fixtures exercise pre-decode structure, not browser pixel decoding (covered by E2E).
  const chunk = (kind, data) => {
    const result = Buffer.alloc(12 + data.length)
    result.writeUInt32BE(data.length)
    result.write(kind, 4)
    data.copy(result, 8)
    return result
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([signature, chunk('IHDR', ihdr), ...(animation ? [chunk('acTL', Buffer.alloc(8))] : []),
    chunk('IDAT', Buffer.from([0])), chunk('IEND', Buffer.alloc(0))])
}

function webpFrame() {
  const frame = Buffer.alloc(14)
  frame.write('VP8L')
  frame.writeUInt32LE(5, 4)
  frame[8] = 0x2f
  frame.writeUInt32LE((127 << 14) | 255, 9)
  const container = Buffer.alloc(12)
  container.write('RIFF')
  container.writeUInt32LE(4 + frame.length, 4)
  container.write('WEBP', 8)
  return Buffer.concat([container, frame])
}

test('avatar preflight reads actual static JPEG, PNG and WebP signature/header dimensions', async () => {
  const jpeg = Buffer.from([0xff,0xd8,0xff,0xc0,0,11,8,0,32,0,64,1,1,0x11,0])
  assert.deepEqual(await inspectAvatarInput(new Blob([jpeg], { type: 'image/jpeg' })), { width: 64, height: 32 })
  assert.deepEqual(await inspectAvatarInput(new Blob([makePngHeader()], { type: 'image/png' })), { width: 256, height: 128 })
  assert.deepEqual(await inspectAvatarInput(new Blob([webpFrame()], { type: 'image/webp' })), { width: 256, height: 128 })
})

test('avatar rejects SVG, spoofed MIME, invalid/truncated data, and oversized files before decode', async () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>'
  await assert.rejects(inspectAvatarInput(new Blob([svg], { type: 'image/svg+xml' })), /JPG/)
  await assert.rejects(inspectAvatarInput(new Blob([svg], { type: 'image/png' })), /사진/)
  await assert.rejects(inspectAvatarInput(new Blob([webpFrame()], { type: 'image/jpeg' })), /사진/)
  await assert.rejects(inspectAvatarInput(new Blob([makePngHeader().subarray(0, 25)], { type: 'image/png' })), /사진/)
  await assert.rejects(inspectAvatarInput(new Blob([new Uint8Array(AVATAR_MAX_INPUT_BYTES + 1)], { type: 'image/png' })), /10 MiB/)
})

test('avatar rejects extreme dimensions and APNG/WebP animation before allocating decoded pixels', async () => {
  await assert.rejects(inspectAvatarInput(new Blob([makePngHeader(8193, 1)], { type: 'image/png' })), /픽셀/)
  await assert.rejects(inspectAvatarInput(new Blob([makePngHeader(8000, 5000)], { type: 'image/png' })), /픽셀/)
  await assert.rejects(inspectAvatarInput(new Blob([makePngHeader(32, 64, true)], { type: 'image/png' })), /움직이는/)
  const frames = webpFrame()
  const anim = Buffer.alloc(8)
  anim.write('ANIM')
  const extended = Buffer.concat([frames.subarray(0, 12), anim, frames.subarray(12)])
  extended.writeUInt32LE(extended.length - 8, 4)
  await assert.rejects(inspectAvatarInput(new Blob([extended], { type: 'image/webp' })), /움직이는/)
})
