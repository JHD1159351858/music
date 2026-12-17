import assert from 'node:assert/strict'
import test from 'node:test'
import { RECORDING_CHUNK_SIZE, RECORDING_DIRECT_LIMIT, uploadPracticeRecording } from './practice-recording-upload'

interface Recorded { fields: Record<string, string>; size: number }

function stubbedFetch(respond: (fields: Record<string, string>) => Response, calls: Recorded[], statusRespond?: () => Response): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!init?.body) {
      assert.ok(String(input).includes('/api/upload/status'), '只有合并阶段会轮询状态')
      return statusRespond ? statusRespond() : Response.json({ state: 'done', url: '/api/files/y', fileId: 'local:y' })
    }
    const form = init.body as FormData
    const fields: Record<string, string> = {}
    for (const [key, value] of form.entries()) if (typeof value === 'string') fields[key] = value
    const file = form.get('file') as File
    calls.push({ fields, size: file.size })
    return respond(fields)
  }) as typeof fetch
}

test('小录音直接单次上传', async () => {
  const calls: Recorded[] = []
  const original = globalThis.fetch
  globalThis.fetch = stubbedFetch(() => Response.json({ url: '/api/files/x', fileId: 'local:x' }), calls)
  try {
    const blob = new Blob([new Uint8Array(1024)], { type: 'audio/webm' })
    const uploaded = await uploadPracticeRecording(blob, { userId: 's1', filename: 'a.webm' })
    assert.equal(uploaded.fileId, 'local:x')
    assert.ok(blob.size < RECORDING_DIRECT_LIMIT)
  } finally { globalThis.fetch = original }
  assert.equal(calls.length, 1)
  assert.equal(calls[0]!.fields.chunk_total, undefined)
})

test('大录音按分片序号与总数上传，合并阶段轮询状态拿到文件信息', async () => {
  const size = RECORDING_DIRECT_LIMIT + 1
  const expectedTotal = Math.ceil(size / RECORDING_CHUNK_SIZE)
  const calls: Recorded[] = []
  const original = globalThis.fetch
  let polls = 0
  globalThis.fetch = stubbedFetch(fields => {
    const done = Number(fields.chunk_index) === expectedTotal - 1
    return Response.json(done ? { pending: true, finalizing: true, received: expectedTotal, total: expectedTotal } : { pending: true, received: Number(fields.chunk_index) + 1, total: expectedTotal })
  }, calls, () => {
    polls += 1
    return polls < 2 ? Response.json({ state: 'running' }) : Response.json({ state: 'done', url: '/api/files/y', fileId: 'local:y' })
  })
  const progress: number[] = []
  try {
    const uploaded = await uploadPracticeRecording(new Blob([new Uint8Array(size)], { type: 'audio/webm' }), { userId: 's1', filename: 'a.webm', onProgress: percent => progress.push(percent) })
    assert.equal(uploaded.fileId, 'local:y')
  } finally { globalThis.fetch = original }
  assert.equal(calls.length, expectedTotal)
  assert.deepEqual(calls.map(item => item.fields.chunk_index), Array.from({ length: expectedTotal }, (_, index) => String(index)))
  assert.ok(calls.every(item => item.fields.chunk_total === String(expectedTotal)))
  assert.ok(calls.every(item => item.fields.upload_id === calls[0]!.fields.upload_id))
  assert.ok(calls.slice(0, -1).every(item => item.size === RECORDING_CHUNK_SIZE))
  assert.equal(progress.at(-1), 100)
  assert.equal(polls, 2)
})

test('超过单次录音上限时在本地拦下', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (async () => { throw new Error('不该发起请求') }) as typeof fetch
  try {
    await assert.rejects(
      uploadPracticeRecording({
        size: 513 * 1024 * 1024,
        type: 'audio/webm',
        slice: () => new Blob(),
      } as unknown as Blob, { userId: 's1', filename: 'a.webm' }),
      /单次录音上限/
    )
  } finally { globalThis.fetch = original }
})

test('网络中断给出可读提示而不是 Failed to fetch', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch
  try {
    await assert.rejects(
      uploadPracticeRecording(new Blob([new Uint8Array(16)], { type: 'audio/webm' }), { userId: 's1', filename: 'a.webm' }),
      /网络中断/
    )
  } finally { globalThis.fetch = original }
})
