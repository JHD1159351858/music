import assert from 'node:assert/strict'
import { test, beforeEach, afterEach } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { PDFDocument } from 'pdf-lib'
import { signAuthToken, AUTH_SESSION_COOKIE } from '@/lib/auth-session'
import { createLocalDatabaseClient } from '@/lib/local-database'
import { saveLocalFile } from '@/lib/local-files'
import { GET as listScores, POST as createScore } from '@/app/api/scores/route'
import { GET as readScore } from '@/app/api/scores/[id]/route'
import { GET as readFile } from '@/app/api/files/[id]/route'
import { prepareScoreDownload } from './score-download'

const teacher = 't0000000-0000-0000-0000-000000000001'
const student = 's0000000-0000-0000-0000-000000000001'
const other = 's0000000-0000-0000-0000-000000000002'
const pngs = [
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAMAAAAFCAIAAAAPE8H1AAAAEUlEQVR4nGP8zwAFTDAGARYAMfsBCTtjPh4AAAAASUVORK5CYII=', 'base64'),
  Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAcAAAACCAIAAAAb/VE3AAAAFElEQVR4nGNkYPjPgAGYMIUYGBgAKVsBA4pWljYAAAAASUVORK5CYII=', 'base64'),
]
const keys = ['ZHIYIN_DATA_DIR', 'ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET', 'ZHIYIN_STUDENT_TEST_MODE'] as const
let original: Record<string, string | undefined>
let directory: string
let actor = student
let fileReads = 0
let originalFetch: typeof fetch

async function request(url: string, userId: string, body?: Record<string, unknown>) {
  const token = await signAuthToken({ kind: 'session', userId, role: userId === teacher ? 'teacher' : 'student', expiresAt: Date.now() + 60000 })
  return new Request(new URL(url, 'http://localhost'), { method: body ? 'POST' : 'GET', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
}

beforeEach(async () => {
  original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  directory = await mkdtemp(path.join(os.tmpdir(), 'zhiyin-score-download-'))
  process.env.ZHIYIN_DATA_DIR = directory
  process.env.ZHIYIN_STORAGE_MODE = 'local'
  process.env.ZHIYIN_SESSION_SECRET = 'download-regression-secret-at-least-32-characters'
  delete process.env.ZHIYIN_STUDENT_TEST_MODE
  createLocalDatabaseClient()
  actor = student
  fileReads = 0
  originalFetch = global.fetch
  global.fetch = async input => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const uri = new URL(url, 'http://localhost')
    const id = uri.pathname.split('/').at(-1)!
    const context = { params: Promise.resolve({ id }) }
    if (uri.pathname.startsWith('/api/scores/')) return readScore(await request(uri.href, actor), context)
    assert.ok(uri.pathname.startsWith('/api/files/'))
    fileReads++
    return readFile(await request(uri.href, actor), context)
  }
})

afterEach(async () => {
  global.fetch = originalFetch
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()))
  await rm(directory, { recursive: true, force: true })
})

async function score(owner: string, pdf = false, published = false, targetClasses: string[] = []) {
  const content = pdf ? [Buffer.from(await (await PDFDocument.create()).save())] : pngs
  const pages = []
  for (const [index, bytes] of content.entries()) {
    const file = await saveLocalFile(bytes, `原第${index + 1}页.${pdf ? 'pdf' : 'png'}`, pdf ? 'application/pdf' : 'image/png', owner)
    pages.push({ file_id: file.fileId, file_name: file.name, file_type: file.type, image_url: null })
  }
  const response = await createScore(await request('/api/scores', owner, { user_id: owner, title: '下载样本', composer: '测试', category: 'domestic', pages: pages.reverse(), published, target_classes: targetClasses }))
  assert.equal(response.status, 201, await response.clone().text())
  const data: { id: string } = await response.json()
  return { ...data, content }
}

test('a private score owner downloads original image bytes and the PDF follows saved page order', async () => {
  const saved = await score(student)
  const image = await prepareScoreDownload(saved.id, { format: 'page', pageIndex: 0 })
  assert.deepEqual(Buffer.from(await image.blob.arrayBuffer()), pngs[1])
  assert.match(image.name, /\.png$/)
  const full = await prepareScoreDownload(saved.id, { format: 'pdf' })
  const pdf = await PDFDocument.load(await full.blob.arrayBuffer())
  assert.deepEqual(pdf.getPages().map(page => [page.getWidth(), page.getHeight()]), [[7, 2], [3, 5]])
})

test('original PDF remains byte-identical and student private scores reject other students and teachers', async () => {
  const saved = await score(teacher, true)
  actor = teacher
  const full = await prepareScoreDownload(saved.id, { format: 'pdf' })
  assert.deepEqual(Buffer.from(await full.blob.arrayBuffer()), saved.content[0])
  const personal = await score(student)
  for (actor of [other, teacher]) await assert.rejects(prepareScoreDownload(personal.id, { format: 'pdf' }), /不存在|范围/)
})

test('class scope and withdrawal are checked again before reading download bytes', async () => {
  const saved = await score(teacher, false, true, ['不存在的班级'])
  await assert.rejects(prepareScoreDownload(saved.id, { format: 'pdf' }), /不存在|范围/)
  assert.equal(fileReads, 0)
  const client = createLocalDatabaseClient()
  await client.from('scores').update({ target_classes: [] }).eq('id', saved.id)
  assert.equal((await prepareScoreDownload(saved.id, { format: 'pdf' })).blob.type, 'application/pdf')
  await client.from('scores').update({ published: false }).eq('id', saved.id)
  const before = fileReads
  await assert.rejects(prepareScoreDownload(saved.id, { format: 'pdf' }), /不存在|范围/)
  assert.equal(fileReads, before)
})

test('keyword API uses the same matching across metadata and filters inaccessible results', async () => {
  const saved = await score(student)
  const visible: { id: string }[] = await (await listScores(await request('/api/scores?q=%E5%9B%BD%E5%86%85%20%E6%B5%8B%E8%AF%95', student))).json()
  assert.deepEqual(visible.map(item => item.id), [saved.id])
  assert.deepEqual(await (await listScores(await request('/api/scores?q=%25', student))).json(), [])
  assert.deepEqual(await (await listScores(await request('/api/scores?q=%E4%B8%8B%E8%BD%BD', other))).json(), [])
})

test('teacher libraries return all batches in stable order above one thousand items', async () => {
  const rows = Array.from({ length: 1003 }, (_, i) => ({
    id: 'volume-' + String(i).padStart(4, '0'), title: '分册', composer: '测试作者',
    difficulty: 'beginner', source: 'teacher', owner_id: teacher, published: false, created_at: '2025-01-02T00:00:00.000Z',
  }))
  const client = createLocalDatabaseClient()
  assert.equal((await client.from('scores').insert(rows)).error, null)
  assert.equal((await client.from('scores').insert({ ...rows[0], id: 'volume-hidden', source: 'student', owner_id: other })).error, null)
  const response = await listScores(await request('/api/scores?q=' + encodeURIComponent('分册'), teacher))
  assert.equal(response.status, 200)
  const found: { id: string }[] = await response.json()
  assert.deepEqual(found.map(score => score.id), rows.map(score => score.id).reverse())
})
