import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { AUTH_SESSION_COOKIE, signAuthToken } from '@/lib/auth-session'
import { createLocalDatabaseClient } from '@/lib/local-database'
import * as uploadApi from './route'
import * as statusApi from './status/route'

const student = 's0000000-0000-0000-0000-000000000001'
const other = 's0000000-0000-0000-0000-000000000002'
const keys = ['ZHIYIN_DATA_DIR', 'ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET', 'COZE_BUCKET_ENDPOINT_URL', 'COZE_BUCKET_NAME'] as const
const chunksRoot = path.join(os.tmpdir(), 'zhiyin-upload-chunks')
let original: Record<string, string | undefined>
let directory: string

beforeEach(async () => {
  original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  directory = await mkdtemp(path.join(os.tmpdir(), 'zhiyin-upload-chunks-test-'))
  process.env.ZHIYIN_DATA_DIR = directory
  process.env.ZHIYIN_STORAGE_MODE = 'local'
  delete process.env.COZE_BUCKET_ENDPOINT_URL
  delete process.env.COZE_BUCKET_NAME
  process.env.ZHIYIN_SESSION_SECRET = 'isolated-chunk-upload-secret-at-least-32-characters'
  createLocalDatabaseClient()
})
afterEach(async () => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  await rm(directory, { recursive: true, force: true })
  await rm(chunksRoot, { recursive: true, force: true })
})

async function post(userId: string, bytes: Buffer, fields: Record<string, string>, type = 'audio/webm') {
  const form = new FormData()
  form.set('user_id', userId)
  form.set('file', new File([Uint8Array.from(bytes)], 'practice_recording.webm', { type }))
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  const token = await signAuthToken({ kind: 'session', userId, role: 'student', expiresAt: Date.now() + 60_000 })
  return uploadApi.POST(new Request('http://localhost/api/upload', { method: 'POST', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}` }, body: form }))
}

async function readStatus(userId: string, uploadId: string) {
  const token = await signAuthToken({ kind: 'session', userId, role: 'student', expiresAt: Date.now() + 60_000 })
  const url = `http://localhost/api/upload/status?upload_id=${uploadId}&user_id=${userId}`
  return statusApi.GET(new Request(url, { headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}` } }))
}

async function waitForFinalize(userId: string, uploadId: string) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await readStatus(userId, uploadId)
    const body = await response.json() as { state?: string; fileId?: string; url?: string; error?: string }
    if (body.state === 'running') {
      await new Promise(resolve => setTimeout(resolve, 20))
      continue
    }
    return { status: response.status, body }
  }
  throw new Error('finalize 未在预期的时间内完成')
}

test('录音分片按顺序拼接成一个文件后入库', async () => {
  const uploadId = randomUUID()
  const parts = [Buffer.from('part-one-'), Buffer.from('part-two-'), Buffer.from('part-three')]
  for (const [index, part] of parts.entries()) {
    const response = await post(student, part, { upload_id: uploadId, chunk_index: String(index), chunk_total: String(parts.length) })
    assert.equal(response.status, 200, await response.clone().text())
    const body = await response.json() as { pending?: boolean; finalizing?: boolean; received?: number }
    if (index < parts.length - 1) {
      assert.equal(body.pending, true)
      assert.equal(body.received, index + 1)
      assert.equal(body.finalizing, undefined)
      continue
    }
    assert.equal(body.finalizing, true)
  }
  const finished = await waitForFinalize(student, uploadId)
  assert.equal(finished.status, 200, JSON.stringify(finished.body))
  assert.ok(finished.body.fileId?.startsWith('local:'))
  assert.ok(finished.body.url)
  const stored = await readFile(path.join(directory, 'uploads', `${finished.body.fileId!.slice('local:'.length)}.bin`))
  assert.equal(stored.toString(), Buffer.concat(parts).toString())
})

test('各有一次会话编号，其他用户的分片不会混入同一份录音', async () => {
  const uploadId = randomUUID()
  const mine = await post(student, Buffer.from('student-part'), { upload_id: uploadId, chunk_index: '0', chunk_total: '2' })
  assert.equal((await mine.json() as { pending: boolean }).pending, true)
  const foreign = await post(other, Buffer.from('other-part'), { upload_id: uploadId, chunk_index: '1', chunk_total: '2' })
  assert.equal((await foreign.json() as { pending: boolean }).pending, true, '别人的分片不能补齐我的会话')
})

test('分片上传拒绝图片、非法会话编号与越界序号', async () => {
  const uploadId = randomUUID()
  assert.equal((await post(student, Buffer.from('png'), { upload_id: uploadId, chunk_index: '0', chunk_total: '2' }, 'image/png')).status, 415)
  assert.equal((await post(student, Buffer.from('chunk'), { upload_id: 'not-a-uuid', chunk_index: '0', chunk_total: '2' })).status, 400)
  assert.equal((await post(student, Buffer.from('chunk'), { upload_id: uploadId, chunk_index: '2', chunk_total: '2' })).status, 400)
  assert.equal((await post(student, Buffer.from('chunk'), { upload_id: uploadId, chunk_index: '0', chunk_total: '999' })).status, 400)
})
