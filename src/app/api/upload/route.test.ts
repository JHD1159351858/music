import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { AUTH_SESSION_COOKIE, signAuthToken } from '@/lib/auth-session'
import { verifyScoreUploadReceipt } from '@/lib/score-upload-receipt'
import { mockCozeBucket } from '@/test/coze-storage-fixture'
import { DELETE, POST } from './route'

test('Coze uploads enforce avatar roles and image types, sign the stored bytes and remove abandoned covers', async t => {
  const teacher = 't0000000-0000-0000-0000-000000000001'
  const student = 's0000000-0000-0000-0000-000000000001'
  const keys = ['ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET', 'CODER_SUPABASE_URL', 'CODER_SUPABASE_SERVICE_ROLE_KEY', 'CODER_SUPABASE_TENANT_ID'] as const
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  const bucket = await mockCozeBucket(t)
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1')
    response.setHeader('content-type', 'application/json')
    if (url.pathname === '/rest/v1/profiles') {
      const id = url.searchParams.get('id')?.slice(3) ?? teacher
      response.end(JSON.stringify([{ id, nickname: '测试', role: id === teacher ? 'teacher' : 'student', class_name: null }]))
    } else if (request.method === 'GET' && ['/rest/v1/scores', '/rest/v1/practice_records', '/rest/v1/submissions', '/rest/v1/map_musicians'].includes(url.pathname)) {
      response.end('[]')
    } else { response.statusCode = 404; response.end('{}') }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  process.env.ZHIYIN_STORAGE_MODE = 'supabase'
  process.env.ZHIYIN_SESSION_SECRET = 'isolated-avatar-upload-secret-at-least-32-characters'
  process.env.CODER_SUPABASE_URL = base
  process.env.CODER_SUPABASE_SERVICE_ROLE_KEY = 'test-service-key'
  process.env.CODER_SUPABASE_TENANT_ID = 'test-tenant'
  const upload = async (userId: string, bytes: Buffer, type: string, purpose?: string) => {
    const form = new FormData()
    form.set('user_id', userId)
    form.set('file', new File([Uint8Array.from(bytes)], '琴谱测试.png', { type }))
    if (purpose) form.set('purpose', purpose)
    const token = await signAuthToken({ kind: 'session', userId, role: userId === teacher ? 'teacher' : 'student', expiresAt: Date.now() + 60000 })
    return POST(new Request('http://localhost/api/upload', { method: 'POST', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}` }, body: form }))
  }
  try {
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082', 'hex')
    assert.equal((await upload(student, png, 'image/png', 'map-avatar')).status, 403)
    for (const [bytes, type] of [[Buffer.from('<svg/>'), 'image/png'], [png, 'image/jpeg'], [Buffer.from('<svg/>'), 'image/svg+xml'], [Buffer.from('%PDF-test'), 'application/pdf']] as const) {
      assert.equal((await upload(teacher, bytes, type, 'map-avatar')).status, 415)
    }
    assert.equal(bucket.files.size, 0)
    const avatarResponse = await upload(teacher, png, 'image/png', 'map-avatar')
    assert.equal(avatarResponse.status, 200, await avatarResponse.clone().text())
    const avatar = await avatarResponse.json() as { fileId: string; receipt: string; url: string; name: string }
    assert.match(avatar.fileId, /^coze:/)
    assert.equal(avatar.name, '琴谱测试.png')
    assert.deepEqual(bucket.files.get(avatar.fileId.slice(5)), png)
    assert.equal(avatar.url, `https://signed.invalid/${avatar.fileId.slice(5)}`)
    assert.equal(verifyScoreUploadReceipt(avatar.receipt, { fileId: avatar.fileId, ownerId: teacher, purpose: 'map-avatar' }), 'image/png')
    const generalResponse = await upload(student, Buffer.from('legacy-score-image-fixture'), 'image/png')
    assert.equal(generalResponse.status, 200, await generalResponse.clone().text())
    const general = await generalResponse.json() as { fileId: string; receipt: string }
    assert.equal(verifyScoreUploadReceipt(general.receipt, { fileId: general.fileId, ownerId: student }), 'image/png')
    assert.equal(verifyScoreUploadReceipt(general.receipt, { fileId: general.fileId, ownerId: student, purpose: 'map-avatar' }), null)
    assert.equal(bucket.files.size, 2)
    assert.equal((await upload(student, Buffer.from('<svg/>'), 'image/png', 'score-cover')).status, 415)
    const coverResponse = await upload(student, png, 'image/png', 'score-cover')
    assert.equal(coverResponse.status, 200, await coverResponse.clone().text())
    const cover = await coverResponse.json() as { fileId: string; receipt: string }
    assert.equal(verifyScoreUploadReceipt(cover.receipt, { fileId: cover.fileId, ownerId: student, purpose: 'score-cover' }), 'image/png')
    assert.equal(verifyScoreUploadReceipt(general.receipt, { fileId: general.fileId, ownerId: student, purpose: 'score-cover' }), null)
    assert.equal(verifyScoreUploadReceipt(avatar.receipt, { fileId: avatar.fileId, ownerId: teacher, purpose: 'score-cover' }), null)
    const token = await signAuthToken({ kind: 'session', userId: student, role: 'student', expiresAt: Date.now() + 60000 })
    const cleanup = await DELETE(new Request('http://localhost/api/upload', {
      method: 'DELETE', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ file_id: cover.fileId, receipt: cover.receipt }),
    }))
    assert.equal(cleanup.status, 200, await cleanup.clone().text())
    assert.deepEqual(await cleanup.json(), { removed: true })
    assert.equal(bucket.files.has(cover.fileId.slice(5)), false)
    assert.equal(bucket.files.size, 2)
    const scorePageResponse = await upload(student, png, 'image/png', 'score-page')
    assert.equal(scorePageResponse.status, 200, await scorePageResponse.clone().text())
    const scorePage = await scorePageResponse.json() as { fileId: string; receipt: string }
    assert.equal(verifyScoreUploadReceipt(scorePage.receipt, { fileId: scorePage.fileId, ownerId: student, purpose: 'score-page' }), 'image/png')
    assert.equal(verifyScoreUploadReceipt(scorePage.receipt, { fileId: scorePage.fileId, ownerId: student, purpose: 'score-cover' }), null)
    const pageToken = await signAuthToken({ kind: 'session', userId: student, role: 'student', expiresAt: Date.now() + 60000 })
    const pageCleanup = await DELETE(new Request('http://localhost/api/upload', {
      method: 'DELETE', headers: { cookie: `${AUTH_SESSION_COOKIE}=${pageToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ file_id: scorePage.fileId, receipt: scorePage.receipt }),
    }))
    assert.equal(pageCleanup.status, 200, await pageCleanup.clone().text())
    assert.deepEqual(await pageCleanup.json(), { removed: true })
    assert.equal(bucket.files.has(scorePage.fileId.slice(5)), false)
    assert.equal(bucket.files.size, 2)
    const pdfResponse = await upload(student, Buffer.from('%PDF-1.4 score page fixture'), 'application/pdf', 'score-page')
    assert.equal(pdfResponse.status, 200, await pdfResponse.clone().text())
    assert.equal(bucket.files.size, 3)
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()))
    for (const key of keys) {
      if (before[key] === undefined) delete process.env[key]
      else process.env[key] = before[key]
    }
  }
})
