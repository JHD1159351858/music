import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { PDFDocument } from 'pdf-lib'
import { MAX_SCORE_PAGES } from '@/lib/score-pages'
import { AUTH_SESSION_COOKIE, signAuthToken } from '@/lib/auth-session'
import { uploadCozeFile } from '@/lib/coze-files'
import { mockCozeBucket } from '@/test/coze-storage-fixture'
import { createLocalDatabaseClient } from '@/lib/local-database'
import { deleteLocalFile, getLocalFileUrl, localFileMetadata, saveLocalFile, serveLocalFile } from '@/lib/local-files'
import { createScoreUploadReceipt } from '@/lib/score-upload-receipt'
import { GET as listScores, POST as createScore } from './route'
import { GET as readScore, PATCH as editScore, DELETE as deleteScore } from './[id]/route'
import { GET as listPractice } from '../practice-list/route'
import { POST as savePractice } from '../practice/route'
import { DELETE as deletePractice } from '../practice/[id]/route'
import { GET as renewFile, POST as uploadFile } from '../upload/route'
import { GET as downloadFile } from '../files/[id]/route'
import { GET as listFolders, POST as createFolder, PATCH as moveScore } from '../score-folders/route'
import { GET as listMarks, POST as draw, DELETE as erase } from './[id]/marks/route'
import { assignedScore } from '@/lib/teaching-server'
import { createSupabaseServer } from '@/lib/supabase-server'
import type { PracticeTask } from '@/lib/teaching-types'
import type { ScorePage, TeachingScore } from '@/lib/teaching-types'

const teacher = 't0000000-0000-0000-0000-000000000001'
const student = 's0000000-0000-0000-0000-000000000001'
const other = 's0000000-0000-0000-0000-000000000002'
const keys = ['ZHIYIN_DATA_DIR', 'ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET', 'ZHIYIN_STUDENT_TEST_MODE', 'ZHIYIN_FILE_STORAGE', 'COZE_BUCKET_ENDPOINT_URL', 'COZE_BUCKET_NAME'] as const
let original: Record<string, string | undefined>
let directory: string
beforeEach(async () => {
  original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  directory = await mkdtemp(path.join(os.tmpdir(), 'zhiyin-score-api-'))
  process.env.ZHIYIN_DATA_DIR = directory
  process.env.ZHIYIN_STORAGE_MODE = 'local'
  process.env.ZHIYIN_SESSION_SECRET = 'isolated-score-api-test-secret-at-least-32-characters'
  delete process.env.ZHIYIN_STUDENT_TEST_MODE
  delete process.env.COZE_BUCKET_ENDPOINT_URL
  delete process.env.COZE_BUCKET_NAME
})
afterEach(async () => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  assert.ok(path.resolve(directory).startsWith(path.resolve(os.tmpdir()) + path.sep))
  await rm(directory, { recursive: true, force: true })
})
async function request(url: string, userId: string, body?: Record<string, unknown>, role?: 'teacher' | 'student') {
  const token = await signAuthToken({ kind: 'session', userId, role: role ?? (userId === teacher ? 'teacher' : 'student'), expiresAt: Date.now() + 60_000 })
  return new Request(`http://localhost${url}`, { method: body ? 'POST' : 'GET', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
}
const context = (id: string) => ({ params: Promise.resolve({ id }) })
async function ownFile(userId: string, type = 'image/png') {
  return saveLocalFile(Buffer.from('isolated-test-file'), type.startsWith('audio/') ? '练习.webm' : '琴谱.png', type, userId)
}
async function privateScore() {
  createLocalDatabaseClient()
  const file = await ownFile(student)
  const response = await createScore(await request('/api/scores', student, { user_id: student, title: '我的琴谱', composer: '自选', category: 'domestic', difficulty: 'beginner', file_id: file.fileId, file_type: file.type, published: true, target_classes: ['钢琴二班'] }))
  assert.equal(response.status, 201, await response.clone().text())
  return response.json() as Promise<{ id: string; source: string; published: boolean; target_classes: string[] }>
}
async function pageFile(userId: string, type = 'image/png'): Promise<ScorePage> {
  const file = await ownFile(userId, type)
  return { file_id: file.fileId, image_url: null, file_name: file.name, file_type: 'image/png' }
}
const scoreBody = (pages: ScorePage[]) => ({ user_id: student, title: '多页曲谱', composer: '自选', category: 'domestic', difficulty: 'beginner', pages })

const coverPng = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082', 'hex')
const coverFile = (ownerId: string) => saveLocalFile(coverPng, '曲目封面.png', 'image/png', ownerId)

async function pdfBytes(pageCount: number) {
  const document = await PDFDocument.create()
  for (let index = 0; index < pageCount; index++) document.addPage([300, 400 + index])
  return new Uint8Array(await document.save())
}

async function uploadPersonalPdf(bytes: Uint8Array<ArrayBuffer>, type = 'application/pdf') {
  const form = new FormData()
  form.set('user_id', student)
  form.set('file', new File([bytes], '个人曲集.pdf', { type }))
  const { headers } = await request('/api/upload', student)
  return uploadFile(new Request('http://localhost/api/upload', { method: 'POST', headers, body: form }))
}

test('private and classroom folders preserve ownership and score visibility', async () => {
  const privateOne = await privateScore()
  for (const user of [student, teacher]) {
    assert.equal((await createFolder(await request('/api/score-folders', user, { name: '第一乐章' }))).status, 200)
  }
  assert.deepEqual(await (await listFolders(await request('/api/score-folders', other))).json(), [])
  const placement = { score_id: privateOne.id, name: '第一乐章' }
  assert.equal((await moveScore(await request('/api/score-folders', teacher, placement))).status, 404)
  assert.equal((await moveScore(await request('/api/score-folders', student, placement))).status, 200)
  const personal = await (await readScore(await request('/api/scores', student), context(privateOne.id))).json()
  assert.equal(personal.folder_name, '第一乐章')
  assert.equal((await readScore(await request('/api/scores', other), context(privateOne.id))).status, 404)
  const pages = [await pageFile(teacher)]
  const shared = await (await createScore(await request('/api/scores', teacher, { ...scoreBody(pages), user_id: teacher, published: true }))).json()
  assert.equal((await moveScore(await request('/api/score-folders', teacher, { ...placement, score_id: shared.id }))).status, 200)
  const visible = await (await readScore(await request('/api/scores', student), context(shared.id))).json()
  assert.equal(visible.folder_name, '第一乐章')
  assert.equal((await moveScore(await request('/api/score-folders', student, { ...placement, score_id: shared.id }))).status, 404)
})

test('annotations persist per personal file across page reorder and can only be erased by the owner', async () => {
  const pages = [await pageFile(student), await pageFile(student)]
  const score = await (await createScore(await request('/api/scores', student, scoreBody(pages)))).json()
  const ctx = context(score.id)
  const pathFor = (index: number, file: string) => '/api/scores/' + score.id + '/marks?' + new URLSearchParams({ page: String(index), file })
  const first = pathFor(0, pages[0].file_id!)
  const second = pathFor(1, pages[1].file_id!)
  const stroke = { id: crypto.randomUUID(), tool: 'marker', points: [[12,24], [300,400]] }
  assert.equal((await draw(await request(first, student, stroke), ctx)).status, 201)
  assert.deepEqual(await (await listMarks(await request(first, student), ctx)).json(), [stroke])
  assert.deepEqual(await (await listMarks(await request(second, student), ctx)).json(), [])
  assert.equal((await listMarks(await request(first, other), ctx)).status, 404)
  assert.equal((await erase(await request(first, teacher, { id: stroke.id }), ctx)).status, 404)
  const edited = await editScore(await request('/api/scores', student, { user_id: student, pages: [...pages].reverse() }), ctx)
  assert.equal(edited.status, 200)
  assert.equal((await listMarks(await request(first, student), ctx)).status, 409)
  const reordered = pathFor(1, pages[0].file_id!)
  assert.deepEqual(await (await listMarks(await request(reordered, student), ctx)).json(), [stroke])
  assert.equal((await erase(await request(reordered, student, { id: stroke.id }), ctx)).status, 200)
  assert.deepEqual(await (await listMarks(await request(reordered, student), ctx)).json(), [])
})

for (const storage of ['local', 'coze'] as const) {
  test(`personal PDF saved once in ${storage} is private, readable, queued and safe to retry`, async t => {
    createLocalDatabaseClient()
    process.env.ZHIYIN_FILE_STORAGE = storage
    const bucket = storage === 'coze' ? await mockCozeBucket(t) : null
    const bytes = await pdfBytes(3)
    const upload = await uploadPersonalPdf(bytes, 'application/octet-stream')
    assert.equal(upload.status, 200, await upload.clone().text())
    const { fileId, type, name, url, receipt } = await upload.json()
    assert.equal(type, 'application/pdf')
    const page = { file_id: fileId, file_type: type, file_name: name, image_url: url, upload_receipt: receipt }
    const body = { ...scoreBody([page]), id: 'c0000000-0000-4000-8000-000000000005' }
    const generalReceipt = createScoreUploadReceipt({ fileId, ownerId: student, fileType: type })
    assert.equal((await createScore(await request('/api/scores', student, scoreBody([{ ...page, upload_receipt: generalReceipt }])))).status, 403)
    assert.equal((await createScore(await request('/api/scores', other, { ...body, user_id: other }))).status, 403)
    assert.equal((await createScore(await request('/api/scores', student, scoreBody([page, await pageFile(student)])))).status, 400)
    const created = await createScore(await request('/api/scores', student, body))
    assert.equal(created.status, 201, await created.clone().text())
    const createdScore = await created.json() as TeachingScore
    assert.equal(createdScore.published, false)
    const retry = await createScore(await request('/api/scores', student, { ...body, pages: [{ ...page, upload_receipt: null }] }))
    assert.equal(retry.status, 200, await retry.clone().text())
    const queued = await (await listPractice(await request('/api/practice-list', student))).json() as TeachingScore[]
    assert.deepEqual(queued.map(score => score.id), [body.id])
    const saved = await (await readScore(await request(`/api/scores/${body.id}`, student), context(body.id))).json() as TeachingScore
    assert.deepEqual(saved.pages?.map(entry => [entry.file_id, entry.file_type]), [[fileId, type]])
    assert.ok(saved.pages?.[0].image_url)
    if (bucket) {
      assert.equal(bucket.files.size, 1)
      assert.deepEqual(bucket.files.get(fileId.slice(5)), Buffer.from(bytes))
    } else {
      const response = await downloadFile(await request(saved.pages[0].image_url, student), context(fileId.slice(6)))
      assert.equal(response.status, 200)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(bytes))
    }
    assert.equal((await readScore(await request(`/api/scores/${body.id}`, other), context(body.id))).status, 404)
  })
}

test('personal PDFs reject corrupt files, pasted URLs and more than 1000 real pages', async () => {
  createLocalDatabaseClient()
  process.env.ZHIYIN_FILE_STORAGE = 'local'
  assert.equal((await uploadPersonalPdf(new TextEncoder().encode('%PDF-1.7\ninvalid'))).status, 415)
  assert.equal((await uploadPersonalPdf(await pdfBytes(1001))).status, 400)
  assert.equal((await uploadPersonalPdf(await pdfBytes(1000))).status, 200)
  const pasted = { file_id: null, file_name: '外链.pdf', file_type: 'application/pdf', image_url: 'https://example.com/score.pdf' }
  assert.equal((await createScore(await request('/api/scores', student, scoreBody([pasted])))).status, 400)
})

test('independent score covers persist, renew in every score response and participate in retry identity', async () => {
  createLocalDatabaseClient()
  const page = await pageFile(student)
  const cover = await coverFile(student)
  const body = { ...scoreBody([page]), id: 'c0000000-0000-4000-8000-000000000001', cover_file_id: cover.fileId, cover_url: 'https://untrusted.invalid/cover.png', cover_receipt: 'not-needed-for-local-file' }
  const response = await createScore(await request('/api/scores', student, body))
  assert.equal(response.status, 201, await response.clone().text())
  const created = await response.json() as TeachingScore
  assert.equal(created.cover_file_id, cover.fileId)
  assert.match(created.cover_url ?? '', /^\/api\/files\//)
  assert.equal(created.file_id, page.file_id)
  assert.deepEqual(created.pages?.map(item => item.file_id), [page.file_id])
  for (const result of [await readScore(await request(`/api/scores/${created.id}`, student), context(created.id)), await listScores(await request('/api/scores', student)), await listPractice(await request('/api/practice-list', student))]) {
    const value = await result.json() as TeachingScore | TeachingScore[]
    const row = Array.isArray(value) ? value.find(item => item.id === created.id) : value
    assert.equal(row?.cover_file_id, cover.fileId)
    assert.match(row?.cover_url ?? '', /^\/api\/files\//)
  }
  const retried = await createScore(await request('/api/scores', student, { ...body, cover_url: '/expired-client-preview' }))
  assert.equal(retried.status, 200)
  assert.match((await retried.json() as TeachingScore).cover_url ?? '', /^\/api\/files\//)
  const changedCover = await coverFile(student)
  assert.equal((await createScore(await request('/api/scores', student, { ...body, cover_file_id: changedCover.fileId }))).status, 409)
  const stored = await createLocalDatabaseClient().from('scores').select('*').eq('id', created.id).single()
  assert.ok(stored.data && !Array.isArray(stored.data))
  assert.equal('cover_url' in stored.data, false)
  assert.equal('cover_receipt' in stored.data, false)
})

test('cover downloads obey the associated score class, publication and private-owner rules', async () => {
  const db = createLocalDatabaseClient()
  const cover = await coverFile(teacher)
  const response = await createScore(await request('/api/scores', teacher, { ...scoreBody([await pageFile(teacher)]), user_id: teacher, cover_file_id: cover.fileId, published: true, target_classes: ['钢琴二班'] }))
  assert.equal(response.status, 201)
  const created = await response.json() as TeachingScore
  const url = await getLocalFileUrl(cover.fileId)
  const download = async (userId: string) => downloadFile(await request(url.url, userId), context(cover.fileId.slice(6)))
  assert.equal((await download(student)).status, 404)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(cover.fileId)}`, student))).status, 404)
  await db.from('profiles').update({ class_name: '钢琴二班' }).eq('id', student)
  assert.equal((await download(student)).status, 200)
  await db.from('scores').update({ published: false }).eq('id', created.id)
  assert.equal((await download(student)).status, 404)
  const privateCover = await coverFile(student)
  const personalResponse = await createScore(await request('/api/scores', student, { ...scoreBody([await pageFile(student)]), cover_file_id: privateCover.fileId }))
  assert.equal(personalResponse.status, 201)
  const privateUrl = await getLocalFileUrl(privateCover.fileId)
  assert.equal((await downloadFile(await request(privateUrl.url, teacher), context(privateCover.fileId.slice(6)))).status, 404)
  assert.equal((await downloadFile(await request(privateUrl.url, other), context(privateCover.fileId.slice(6)))).status, 404)
})

test('score covers reject foreign files, private recordings, fake raster bytes and general remote receipts', async t => {
  createLocalDatabaseClient()
  const base = scoreBody([await pageFile(student)])
  const foreign = await coverFile(other)
  const audio = await ownFile(student, 'audio/webm')
  const fake = await saveLocalFile(Buffer.from('<svg/>'), 'fake.png', 'image/png', student)
  for (const file of [foreign, audio, fake]) {
    assert.ok((await createScore(await request('/api/scores', student, { ...base, cover_file_id: file.fileId }))).status >= 400)
  }
  const bucket = await mockCozeBucket(t)
  const remote = await uploadCozeFile(coverPng, '封面.png', 'image/png', student)
  const generalReceipt = createScoreUploadReceipt({ fileId: remote, ownerId: student, fileType: 'image/png' })
  assert.equal((await createScore(await request('/api/scores', student, { ...base, cover_file_id: remote, cover_receipt: generalReceipt }))).status, 403)
  bucket.files.delete(remote.slice(5))
  const receipt = createScoreUploadReceipt({ fileId: remote, ownerId: student, fileType: 'image/png', purpose: 'score-cover' })
  const valid = await createScore(await request('/api/scores', student, { ...base, cover_file_id: remote, cover_receipt: receipt }))
  assert.equal(valid.status, 201, await valid.clone().text())
  const saved = await valid.json() as TeachingScore
  assert.equal(saved.cover_file_id, remote)
  assert.equal(saved.cover_url, null)
})

test('Coze deployment saves a personal PDF page in the bucket and queue, even with a local database', async t => {
  createLocalDatabaseClient()
  const bucket = await mockCozeBucket(t)
  const endpoint = process.env.COZE_BUCKET_ENDPOINT_URL
  const bucketName = process.env.COZE_BUCKET_NAME
  process.env.ZHIYIN_FILE_STORAGE = 'coze'
  delete process.env.COZE_BUCKET_ENDPOINT_URL
  delete process.env.COZE_BUCKET_NAME
  const uploadPage = async () => {
    const form = new FormData()
    form.set('user_id', student)
    form.set('file', new File([Uint8Array.from(coverPng)], '练习曲-第1页.png', { type: 'image/png' }))
    const { headers } = await request('/api/upload', student)
    return uploadFile(new Request('http://localhost/api/upload', { method: 'POST', headers, body: form }))
  }
  const unavailable = await uploadPage()
  assert.equal(unavailable.status, 503, await unavailable.clone().text())
  process.env.COZE_BUCKET_ENDPOINT_URL = endpoint
  process.env.COZE_BUCKET_NAME = bucketName
  const uploaded = await uploadPage()
  assert.equal(uploaded.status, 200, await uploaded.clone().text())
  const { fileId, url, type, name, receipt } = await uploaded.json()
  assert.match(fileId, /^coze:/)
  assert.deepEqual(bucket.files.get(fileId.slice(5)), coverPng)
  const saved = await createScore(await request('/api/scores', student, scoreBody([
    { file_id: fileId, file_name: name, file_type: type, image_url: url, upload_receipt: receipt },
  ])))
  assert.equal(saved.status, 201, await saved.clone().text())
  const score = await saved.json() as TeachingScore
  const queue = await listPractice(await request('/api/practice-list', student))
  const queued = (await queue.json() as TeachingScore[]).find(row => row.id === score.id)
  assert.equal(queued?.pages?.[0].image_url, `https://signed.invalid/${fileId.slice(5)}`)
  const path = `/api/upload?file_id=${encodeURIComponent(fileId)}`
  assert.equal((await renewFile(await request(path, student))).status, 200)
  assert.equal((await renewFile(await request(path, other))).status, 404)
  assert.equal((await deleteScore(await request(`/api/scores/${score.id}`, student), context(score.id))).status, 200)
  assert.equal(bucket.files.size, 0)
})

test('cover replacement preserves shared references, omitted fields stay unchanged and missing covers never hide scores', async () => {
  createLocalDatabaseClient()
  const cover = await coverFile(student)
  const body = { ...scoreBody([await pageFile(student)]), cover_file_id: cover.fileId }
  const first = await (await createScore(await request('/api/scores', student, body))).json() as TeachingScore
  const second = await (await createScore(await request('/api/scores', student, body))).json() as TeachingScore
  const titleOnly = await editScore(await request(`/api/scores/${first.id}`, student, { user_id: student, title: '只改曲名' }), context(first.id))
  assert.equal((await titleOnly.json() as TeachingScore).cover_file_id, cover.fileId)
  const cleared = await editScore(await request(`/api/scores/${first.id}`, student, { user_id: student, cover_file_id: null }), context(first.id))
  assert.equal(cleared.status, 200)
  assert.equal((await cleared.json() as TeachingScore).cover_file_id, null)
  assert.equal((await localFileMetadata(cover.fileId)).type, 'image/png')
  assert.equal((await deleteScore(await request(`/api/scores/${second.id}`, student), context(second.id))).status, 200)
  await assert.rejects(localFileMetadata(cover.fileId))
  const missing = await coverFile(student)
  const third = await (await createScore(await request('/api/scores', student, { ...body, cover_file_id: missing.fileId }))).json() as TeachingScore
  await deleteLocalFile(missing.fileId)
  const result = await readScore(await request(`/api/scores/${third.id}`, student), context(third.id))
  assert.equal(result.status, 200)
  assert.equal((await result.json() as TeachingScore).cover_url, null)
  const edited = await editScore(await request(`/api/scores/${third.id}`, student, { user_id: student, title: '封面丢失也可改曲名' }), context(third.id))
  assert.equal(edited.status, 200)
  assert.equal((await edited.json() as TeachingScore).cover_file_id, missing.fileId)
})

test('a saved cover removal reports cleanup failure without failing or repeating the score update', async () => {
  createLocalDatabaseClient()
  const cover = await coverFile(student)
  const created = await (await createScore(await request('/api/scores', student, { ...scoreBody([await pageFile(student)]), cover_file_id: cover.fileId }))).json() as TeachingScore
  const metadata = path.join(directory, 'uploads', `${cover.fileId.slice(6)}.json`)
  await rename(metadata, `${metadata}.backup`)
  await mkdir(metadata)
  const response = await editScore(await request(`/api/scores/${created.id}`, student, { user_id: student, cover_file_id: null }), context(created.id))
  assert.equal(response.status, 200, await response.clone().text())
  const saved = await response.json() as TeachingScore & { warning?: string }
  assert.equal(saved.cover_file_id, null)
  assert.equal(saved.cover_url, null)
  assert.match(saved.warning ?? '', /已保存.*封面.*清理失败/)
  assert.deepEqual((await createLocalDatabaseClient().from('scores').select('cover_file_id').eq('id', created.id).single()).data, { cover_file_id: null })
})

test('teacher classification saves and filters by type, period and independent style', async () => {
  createLocalDatabaseClient()
  const page = await pageFile(teacher)
  const body = { id: 'b0000000-0000-4000-8000-000000000001', user_id: teacher, title: '新分类琴谱', composer: '作曲家', category: 'foreign', score_type: '奏鸣曲', period: '18世纪', score_style: '古典', published: true, target_classes: ['钢琴一班'], pages: [page] }
  const response = await createScore(await request('/api/scores', teacher, body))
  assert.equal(response.status, 201, await response.clone().text())
  const created = await response.json() as Record<string, unknown>
  assert.equal(created.score_type, '奏鸣曲')
  assert.equal(created.period, '18世纪')
  assert.equal(created.score_style, '古典')
  assert.equal(created.published, true)
  assert.deepEqual(created.target_classes, ['钢琴一班'])
  assert.equal((await createScore(await request('/api/scores', teacher, body))).status, 200)
  for (const changed of [{ score_type: '练习曲' }, { period: '19世纪' }, { score_style: '浪漫' }]) {
    assert.equal((await createScore(await request('/api/scores', teacher, { ...body, ...changed }))).status, 409)
  }
  for (const query of ['score_type=练习曲', 'period=19世纪', 'score_style=浪漫']) {
    assert.deepEqual(await (await listScores(await request(`/api/scores?${query}`, teacher))).json(), [])
  }
  const matches = await (await listScores(await request('/api/scores?score_type=奏鸣曲&period=18世纪&score_style=古典', teacher))).json() as Array<{ id: string }>
  assert.deepEqual(matches.map(score => score.id), [body.id])
  const db = createLocalDatabaseClient()
  await db.from('scores').update({ difficulty: 'advanced' }).eq('id', body.id)
  const patched = await editScore(await request(`/api/scores/${body.id}`, teacher, { user_id: teacher, title: '修改曲名', difficulty: 'beginner', genre_id: 'unused' }), context(body.id))
  assert.equal(patched.status, 200, await patched.clone().text())
  const updated = await patched.json() as Record<string, unknown>
  assert.equal(updated.score_type, '奏鸣曲')
  assert.equal(updated.period, '18世纪')
  assert.equal(updated.score_style, '古典')
  assert.equal(updated.difficulty, 'advanced')
  assert.deepEqual(updated.target_classes, ['钢琴一班'])
  for (const scoreStyle of ['巴洛克', null]) {
    const result = await editScore(await request(`/api/scores/${body.id}`, teacher, { user_id: teacher, score_style: scoreStyle }), context(body.id))
    assert.equal(result.status, 200, await result.clone().text())
    const edited = await result.json() as TeachingScore
    assert.equal(edited.score_style, scoreStyle)
    assert.equal(edited.period, '18世纪')
    assert.equal(edited.score_type, '奏鸣曲')
  }
})

test('new score classification rejects values outside the exact option sets', async () => {
  createLocalDatabaseClient()
  const page = await pageFile(teacher)
  const body = { user_id: teacher, title: '分类校验', composer: '作曲家', category: 'foreign', difficulty: 'beginner', pages: [page] }
  for (const fields of [{ score_type: '协奏曲' }, { period: '浪漫主义时期' }, { score_style: '古典主义' }]) {
    assert.equal((await createScore(await request('/api/scores', teacher, { ...body, ...fields }))).status, 400)
  }
})

test('editing a legacy score preserves its old classification until explicitly replaced', async () => {
  const db = createLocalDatabaseClient()
  const file = await pageFile(teacher)
  const id = 'b0000000-0000-4000-8000-000000000002'
  const score = await db.from('scores').insert({ id, title: '旧琴谱', composer: '作曲家', category: 'foreign', source: 'teacher', owner_id: teacher, difficulty: 'advanced', score_type: '夜曲', period: '浪漫主义时期', ...file, pages: [file] })
  assert.equal(score.error, null)
  const saved = await editScore(await request(`/api/scores/${id}`, teacher, { user_id: teacher, title: '修改旧谱曲名' }), context(id))
  assert.equal(saved.status, 200, await saved.clone().text())
  const old = await saved.json() as TeachingScore & { difficulty: string }
  assert.equal(old.score_type, '夜曲')
  assert.equal(old.period, '浪漫主义时期')
  assert.equal(old.score_style, null)
  assert.equal(old.file_id, file.file_id)
  assert.equal(old.difficulty, 'advanced')
  const replaced = await editScore(await request(`/api/scores/${id}`, teacher, { user_id: teacher, score_type: '乐曲', period: '19世纪', score_style: '浪漫' }), context(id))
  assert.equal(replaced.status, 200, await replaced.clone().text())
  const current = await replaced.json() as TeachingScore
  assert.equal(current.score_type, '乐曲')
  assert.equal(current.period, '19世纪')
  assert.equal(current.score_style, '浪漫')
})

test('student personal uploads stay private, are queued, editable and deletable only by owner', async () => {
  const score = await privateScore()
  assert.equal(score.source, 'student')
  assert.equal(score.published, false)
  assert.deepEqual(score.target_classes, [])
  assert.equal((await readScore(await request(`/api/scores/${score.id}`, other), context(score.id))).status, 404)
  assert.equal((await readScore(await request(`/api/scores/${score.id}`, teacher), context(score.id))).status, 404)
  assert.equal((await listScores(await request('/api/scores?source=student', other))).status, 200)
  assert.deepEqual(await (await listScores(await request('/api/scores?source=student', other))).json(), [])
  const queue = await (await listPractice(await request('/api/practice-list', student))).json() as { id: string }[]
  assert.deepEqual(queue.map(item => item.id), [score.id])
  assert.equal((await editScore(await request(`/api/scores/${score.id}`, other, { user_id: other, title: '冒改' }), context(score.id))).status, 404)
  const edited = await editScore(await request(`/api/scores/${score.id}`, student, { user_id: student, title: '修改后的琴谱', published: true }), context(score.id))
  assert.equal(edited.status, 200)
  assert.equal((await edited.json() as { published: boolean }).published, false)
  assert.equal((await deleteScore(await request(`/api/scores/${score.id}`, other), context(score.id))).status, 404)
  assert.equal((await deleteScore(await request(`/api/scores/${score.id}`, student), context(score.id))).status, 200)
})

test('student cannot claim another persons uploaded file as their private score', async () => {
  createLocalDatabaseClient()
  const file = await ownFile(other)
  const response = await createScore(await request('/api/scores', student, { user_id: student, title: '非法引用', composer: '自选', category: 'domestic', difficulty: 'beginner', file_id: file.fileId, file_type: file.type }))
  assert.equal(response.status, 403)
})

test('real local signed URLs save successfully and deleting the record revokes its recording', async () => {
  createLocalDatabaseClient()
  const file = await ownFile(student, 'audio/webm')
  const signed = await getLocalFileUrl(file.fileId)
  const response = await savePractice(await request('/api/practice', student, { user_id: student, piece_title: '自选曲', source: 'student', started_at: new Date(Date.now() - 10_000).toISOString(), duration_seconds: 10, pause_count: 1, audio_file_id: file.fileId, audio_url: signed.url }))
  assert.equal(response.status, 201, await response.clone().text())
  const record = await response.json() as { id: string }
  assert.equal((await deletePractice(await request(`/api/practice/${record.id}`, student), context(record.id))).status, 200)
  assert.equal((await serveLocalFile(new Request(`http://localhost${signed.url}`), file.fileId.slice(6))).status, 404)
})

test('private score file URL renewal is available to its owner only', async () => {
  const score = await privateScore()
  const stored = await createLocalDatabaseClient().from('scores').select('file_id').eq('id', score.id).single()
  assert.ok(stored.data && !Array.isArray(stored.data))
  const fileId = stored.data.file_id as string
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(fileId)}`, student))).status, 200)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(fileId)}`, other))).status, 404)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(fileId)}`, teacher))).status, 404)
})

test('even a valid signed private file URL requires its owner session', async () => {
  createLocalDatabaseClient()
  const file = await ownFile(student)
  const { url } = await getLocalFileUrl(file.fileId)
  assert.equal((await downloadFile(await request(url, student), context(file.fileId.slice(6)))).status, 200)
  assert.equal((await downloadFile(await request(url, other), context(file.fileId.slice(6)))).status, 404)
  assert.equal((await downloadFile(await request(url, teacher), context(file.fileId.slice(6)))).status, 404)
  assert.equal((await downloadFile(new Request(`http://localhost${url}`), context(file.fileId.slice(6)))).status, 401)
})

test('class restrictions apply equally to score list, details and the signed file route', async () => {
  const db = createLocalDatabaseClient()
  await db.from('profiles').update({ class_name: '钢琴一班' }).eq('id', student)
  const file = await ownFile(teacher)
  const score = await db.from('scores').insert({ title: '限班琴谱', composer: '作曲家', difficulty: 'beginner', category: 'domestic', file_id: file.fileId, file_type: 'image/png', published: true, target_classes: ['钢琴二班'], source: 'teacher', owner_id: teacher }).select().single()
  assert.equal(score.error, null)
  assert.ok(score.data && !Array.isArray(score.data))
  const id = score.data.id as string
  assert.deepEqual(await (await listScores(await request('/api/scores', student))).json(), [])
  assert.equal((await readScore(await request(`/api/scores/${id}`, student), context(id))).status, 404)
  const { url } = await getLocalFileUrl(file.fileId)
  assert.equal((await downloadFile(await request(url, student), context(file.fileId.slice(6)))).status, 404)
  await db.from('profiles').update({ class_name: '钢琴二班' }).eq('id', student)
  assert.equal((await readScore(await request(`/api/scores/${id}`, student), context(id))).status, 200)
  assert.equal((await downloadFile(await request(url, student), context(file.fileId.slice(6)))).status, 200)
})

test('withdrawn fixed scores and withdrawn random assignments do not remain available to students', async () => {
  const db = createLocalDatabaseClient()
  const score = await db.from('scores').insert({ title: '撤回曲目', composer: '作曲家', difficulty: 'beginner', category: 'domestic', published: false, source: 'teacher', owner_id: teacher }).select().single()
  assert.ok(score.data && !Array.isArray(score.data))
  const task = await db.from('tasks').insert({ title: '任务', description: '练习', teacher_id: teacher, start_at: '2026-01-01T00:00:00Z', end_at: '2027-01-01T00:00:00Z', audience: 'all', score_mode: 'fixed', score_id: score.data.id, requirements: { audio: 'off', record: 'required', video: 'off' } }).select().single()
  assert.ok(task.data && !Array.isArray(task.data))
  const user = { id: student, role: 'student' as const, nickname: '测试学生', class_name: null }
  assert.equal(await assignedScore(createSupabaseServer(), task.data as unknown as PracticeTask, user), null)
  await db.from('task_score_assignments').insert({ task_id: task.data.id, student_id: student, score_id: score.data.id })
  assert.equal(await assignedScore(createSupabaseServer(), { ...task.data, score_mode: 'random' } as unknown as PracticeTask, user), null)
})

test('multiple score images retain order and every page renews in details, library and practice queue', async () => {
  createLocalDatabaseClient()
  const pages = [await pageFile(student), await pageFile(student)]
  const created = await createScore(await request('/api/scores', student, scoreBody(pages)))
  assert.equal(created.status, 201, await created.clone().text())
  const score = await created.json() as TeachingScore
  assert.deepEqual(score.pages?.map(page => page.file_id), pages.map(page => page.file_id))
  assert.equal(score.file_id, pages[0].file_id)
  const detail = await readScore(await request(`/api/scores/${score.id}`, student), context(score.id))
  assert.equal(detail.status, 200, await detail.clone().text())
  const fullScore = await detail.json() as TeachingScore
  assert.deepEqual(fullScore.pages?.map(page => page.file_id), pages.map(page => page.file_id))
  assert.ok(fullScore.pages?.every(page => page.image_url?.startsWith('/api/files/')))
  assert.equal(fullScore.image_url, fullScore.pages?.[0].image_url)
  for (const response of [
    await listScores(await request('/api/scores', student)),
    await listPractice(await request('/api/practice-list', student)),
  ]) {
    assert.equal(response.status, 200, await response.clone().text())
    const current = (await response.json() as TeachingScore[])[0]
    assert.deepEqual(current.pages?.map(page => page.file_id), pages.map(page => page.file_id))
    // 列表只续签封面与首图；整谱链接由详情接口补上。
    assert.ok(current.pages?.[0].image_url?.startsWith('/api/files/'))
    assert.ok(current.pages?.slice(1).every(page => page.image_url === null))
    assert.equal(current.image_url, current.pages?.[0].image_url)
  }
  const listed = await (await listScores(await request('/api/scores?pages=all', student))).json() as TeachingScore[]
  assert.ok(listed[0].pages?.every(page => page.image_url?.startsWith('/api/files/')))
  const reordered = await editScore(await request(`/api/scores/${score.id}`, student, { user_id: student, pages: [...pages].reverse() }), context(score.id))
  assert.equal(reordered.status, 200)
  const changed = await reordered.json() as TeachingScore
  assert.equal(changed.file_id, pages[1].file_id)
  assert.deepEqual(changed.pages?.map(page => page.file_id), [...pages].reverse().map(page => page.file_id))
})

test('all score pages enforce uploader ownership, actual MIME and image/PDF limits', async () => {
  createLocalDatabaseClient()
  const own = await pageFile(student)
  const foreign = await pageFile(other)
  const spoofedPdf = await pageFile(student, 'application/pdf')
  assert.equal((await createScore(await request('/api/scores', student, scoreBody([own, foreign])))).status, 403)
  assert.equal((await createScore(await request('/api/scores', student, scoreBody([own, spoofedPdf])))).status, 403)
  assert.equal((await createScore(await request('/api/scores', student, scoreBody([spoofedPdf])))).status, 403)
  const pdf = await pageFile(teacher, 'application/pdf')
  const teacherBody = { ...scoreBody([pdf]), user_id: teacher }
  const accepted = await createScore(await request('/api/scores', teacher, teacherBody))
  assert.equal(accepted.status, 201, await accepted.clone().text())
  const score = await accepted.json() as TeachingScore
  assert.equal(score.file_type, 'application/pdf')
  assert.equal(score.pages?.[0].file_type, 'application/pdf')
  assert.equal((await createScore(await request('/api/scores', teacher, { ...teacherBody, pages: [pdf, await pageFile(teacher)] }))).status, 400)
})

test('score creation and editing accept 1000 pages and reject 1001', async () => {
  createLocalDatabaseClient()
  const page = await pageFile(student)
  const pages = Array.from({ length: MAX_SCORE_PAGES }, (_, index) => ({ ...page, file_name: `琴谱第 ${index + 1} 页.png` }))
  const created = await createScore(await request('/api/scores', student, scoreBody(pages)))
  assert.equal(created.status, 201, await created.clone().text())
  const saved = await created.json() as TeachingScore
  assert.deepEqual(saved.pages?.map(item => item.file_name), pages.map(item => item.file_name))

  const reordered = [...pages].reverse()
  const updated = await editScore(await request(`/api/scores/${saved.id}`, student, { user_id: student, pages: reordered }), context(saved.id))
  assert.equal(updated.status, 200, await updated.clone().text())
  assert.deepEqual((await updated.json() as TeachingScore).pages?.map(item => item.file_name), reordered.map(item => item.file_name))

  const tooMany = [...pages, page]
  const rejectedCreate = await createScore(await request('/api/scores', student, scoreBody(tooMany)))
  assert.equal(rejectedCreate.status, 400)
  assert.match(await rejectedCreate.text(), /1000 页/)
  const rejectedEdit = await editScore(await request(`/api/scores/${saved.id}`, student, { user_id: student, pages: tooMany }), context(saved.id))
  assert.equal(rejectedEdit.status, 400)
  assert.match(await rejectedEdit.text(), /1000 页/)
})

test('second page downloads and URL renewal obey score publication and class scope', async () => {
  const db = createLocalDatabaseClient()
  await db.from('profiles').update({ class_name: '钢琴一班' }).eq('id', student)
  const pages = [await pageFile(teacher), await pageFile(teacher)]
  const inserted = await db.from('scores').insert({ title: '限班多页谱', composer: '作曲家', difficulty: 'beginner', source: 'teacher', owner_id: teacher, published: true, target_classes: ['钢琴二班'], ...pages[0], pages }).select().single()
  assert.equal(inserted.error, null)
  assert.ok(inserted.data && !Array.isArray(inserted.data))
  const fileId = pages[1].file_id!
  const { url } = await getLocalFileUrl(fileId)
  assert.equal((await downloadFile(await request(url, student), context(fileId.slice(6)))).status, 404)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(fileId)}`, student))).status, 404)
  await db.from('profiles').update({ class_name: '钢琴二班' }).eq('id', student)
  assert.equal((await downloadFile(await request(url, student), context(fileId.slice(6)))).status, 200)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(fileId)}`, student))).status, 200)
  await db.from('scores').update({ published: false }).eq('id', inserted.data.id)
  assert.equal((await downloadFile(await request(url, student), context(fileId.slice(6)))).status, 404)
})

test('removed pages are cleaned only after every score reference is removed and legacy replacement clears pages', async () => {
  createLocalDatabaseClient()
  const pages = [await pageFile(student), await pageFile(student)]
  const first = await (await createScore(await request('/api/scores', student, scoreBody(pages)))).json() as TeachingScore
  const second = await (await createScore(await request('/api/scores', student, scoreBody([pages[1]])))).json() as TeachingScore
  const signed = await getLocalFileUrl(pages[1].file_id!)
  const trimmed = await editScore(await request(`/api/scores/${first.id}`, student, { user_id: student, pages: [pages[0]] }), context(first.id))
  assert.equal(trimmed.status, 200, await trimmed.clone().text())
  assert.equal((await serveLocalFile(new Request(`http://localhost${signed.url}`), pages[1].file_id!.slice(6))).status, 200)
  assert.equal((await deleteScore(await request(`/api/scores/${second.id}`, student), context(second.id))).status, 200)
  assert.equal((await serveLocalFile(new Request(`http://localhost${signed.url}`), pages[1].file_id!.slice(6))).status, 404)
  const replacement = await pageFile(student)
  const replaced = await editScore(await request(`/api/scores/${first.id}`, student, { user_id: student, ...replacement }), context(first.id))
  assert.equal(replaced.status, 200, await replaced.clone().text())
  const updated = await replaced.json() as TeachingScore
  assert.deepEqual(updated.pages?.map(page => page.file_id), [replacement.file_id])
  const originalUrl = await getLocalFileUrl(replacement.file_id!)
  assert.equal((await deleteScore(await request(`/api/scores/${first.id}`, student), context(first.id))).status, 200)
  assert.equal((await serveLocalFile(new Request(`http://localhost${originalUrl.url}`), replacement.file_id!.slice(6))).status, 404)
})

test('create retries repair the queue only for the same saved intent and reject changed pages or metadata', async () => {
  const db = createLocalDatabaseClient()
  const pages = [await pageFile(student), await pageFile(student)]
  const body = { ...scoreBody(pages), id: 'a0000000-0000-4000-8000-000000000001', tips: '慢练' }
  const created = await createScore(await request('/api/scores', student, body))
  assert.equal(created.status, 201, await created.clone().text())
  // PostgreSQL JSONB may return object keys in a different order.
  await db.from('scores').update({ pages: pages.map(page => ({ file_type: page.file_type, file_name: page.file_name, file_id: page.file_id, image_url: page.image_url })) }).eq('id', body.id)
  await db.from('practice_list').delete().eq('user_id', student).eq('score_id', body.id)
  const renewed = await Promise.all(pages.map(async page => ({ ...page, image_url: (await getLocalFileUrl(page.file_id!)).url })))
  const retried = await createScore(await request('/api/scores', student, { ...body, pages: renewed }))
  assert.equal(retried.status, 200, await retried.clone().text())
  assert.equal((await db.from('practice_list').select('id', { count: 'exact', head: true }).eq('score_id', body.id)).count, 1)
  for (const changed of [{ pages: [...pages].reverse() }, { title: '另一个标题' }, { tips: '新的提醒' }, { pages: [pages[0], await pageFile(student)] }]) {
    const conflict = await createScore(await request('/api/scores', student, { ...body, ...changed }))
    assert.equal(conflict.status, 409, await conflict.clone().text())
    assert.match((await conflict.json() as { error: string }).error, /已保存/)
  }
  const stored = await readScore(await request(`/api/scores/${body.id}`, student), context(body.id))
  const unchanged = await stored.json() as TeachingScore
  assert.equal(unchanged.title, body.title)
  assert.equal(unchanged.tips, body.tips)
  assert.deepEqual(unchanged.pages?.map(page => page.file_id), pages.map(page => page.file_id))
})

test('教师曲库全员共享：同事可修改琴谱信息但不能删除，学生无权改教师琴谱', async () => {
  createLocalDatabaseClient()
  const colleague = 't0000000-0000-0000-0000-000000000002'
  const supabase = createSupabaseServer()
  const inserted = await supabase.from('profiles').insert({ id: colleague, nickname: '同事教师', role: 'teacher' })
  assert.equal(inserted.error, null, inserted.error?.message)
  const pages = [await pageFile(teacher)]
  const created = await (await createScore(await request('/api/scores', teacher, { user_id: teacher, title: '共享题库曲目', composer: '作曲家', category: 'domestic', difficulty: 'beginner', published: false, pages }))).json() as TeachingScore
  assert.equal((await readScore(await request(`/api/scores/${created.id}`, colleague, undefined, 'teacher'), context(created.id))).status, 200)
  const edited = await editScore(await request(`/api/scores/${created.id}`, colleague, { user_id: colleague, title: '同事修订', composer: '修订作曲家' }, 'teacher'), context(created.id))
  assert.equal(edited.status, 200, await edited.clone().text())
  const updated = await edited.json() as TeachingScore
  assert.equal(updated.title, '同事修订')
  assert.equal(updated.owner_id, teacher)
  assert.equal(updated.pages?.length, 1)
  assert.equal((await editScore(await request(`/api/scores/${created.id}`, student, { user_id: student, title: '学生改' }), context(created.id))).status, 404)
  assert.equal((await deleteScore(await request(`/api/scores/${created.id}`, colleague, undefined, 'teacher'), context(created.id))).status, 404)
  assert.equal((await deleteScore(await request(`/api/scores/${created.id}`, teacher), context(created.id))).status, 200)
})
