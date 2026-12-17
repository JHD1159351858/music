import assert from 'node:assert/strict'
import { test } from 'node:test'
import { withSeekableDuration } from './recording-duration'

test('非 WebM 与空录音原样返回，损坏文件不阻断保存', async () => {
  const mp4 = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/mp4' })
  assert.equal(await withSeekableDuration(mp4, 60_000), mp4)

  const empty = new Blob([], { type: 'audio/webm' })
  assert.equal(await withSeekableDuration(empty, 60_000), empty)

  const noDuration = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' })
  assert.equal(await withSeekableDuration(noDuration, 0), noDuration)

  const broken = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], { type: 'audio/webm' })
  const patched = await withSeekableDuration(broken, 45 * 60_000)
  assert.ok(patched instanceof Blob)
  assert.equal(patched.type, 'audio/webm')
})
