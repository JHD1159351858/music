import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { AUTH_SESSION_COOKIE, signAuthToken } from '@/lib/auth-session'
import { CHINA_COMPOSERS, EUROPE_COMPOSERS } from '@/lib/composers'
import { uploadCozeFile } from '@/lib/coze-files'
import { mockCozeBucket } from '@/test/coze-storage-fixture'
import { createLocalDatabaseClient } from '@/lib/local-database'
import { deleteLocalFile, getLocalFileUrl, localFileMetadata, saveLocalFile } from '@/lib/local-files'
import { CHINA_MAP_REVISION, WESTERN_MAP_REVISION, type MapMusician } from '@/lib/map-musician-types'
import { validateMapAvatar } from '@/lib/map-musicians'
import { createScoreUploadReceipt } from '@/lib/score-upload-receipt'
import { createSupabaseServer } from '@/lib/supabase-server'
import { ApiError } from '@/lib/teaching-server'
import { GET as downloadFile } from '../files/[id]/route'
import { GET as renewFile } from '../upload/route'
import { PUT as correctLocation } from './[id]/location/route'
import { DELETE, PATCH } from './[id]/route'
import { GET, POST } from './route'

const teacher = 't0000000-0000-0000-0000-000000000001'
const student = 's0000000-0000-0000-0000-000000000001'
const otherTeacher = 't0000000-0000-0000-0000-000000000002'
const keys = ['ZHIYIN_DATA_DIR', 'ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET'] as const
let original: Record<string, string | undefined>
let directory: string
beforeEach(async () => {
  original = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  directory = mkdtempSync(path.join(tmpdir(), 'zhiyin-map-musicians-'))
  process.env.ZHIYIN_DATA_DIR = directory
  process.env.ZHIYIN_STORAGE_MODE = 'local'
  process.env.ZHIYIN_SESSION_SECRET = 'map-musicians-isolated-test-secret-at-least-32-characters'
  await createLocalDatabaseClient().from('profiles').insert({ id: otherTeacher, nickname: '另一位教师', role: 'teacher' })
})
afterEach(() => {
  for (const key of keys) {
    if (original[key] === undefined) delete process.env[key]
    else process.env[key] = original[key]
  }
  assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep))
  rmSync(directory, { recursive: true, force: true })
})
async function request(url: string, userId?: string, body?: Record<string, unknown>, method = body ? 'POST' : 'GET') {
  const headers = new Headers({ 'content-type': 'application/json' })
  if (userId) headers.set('cookie', `${AUTH_SESSION_COOKIE}=${await signAuthToken({ kind: 'session', userId, role: userId.startsWith('t') ? 'teacher' : 'student', expiresAt: Date.now() + 60_000 })}`)
  return new Request(`http://localhost${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
}
const context = (id: string) => ({ params: Promise.resolve({ id }) })
const draft = () => ({ name: '教师补充音乐家', years: '', era: 'modern', region: '上海', x: 62.5, y: 50, map_kind: 'china', map_revision: CHINA_MAP_REVISION, intro: '仅用于验证的教师资料', works: '', note: '', sources: [], avatar_file_id: null })
async function create(body: Record<string, unknown> = draft()) {
  const response = await POST(await request('/api/map-musicians', teacher, body))
  assert.equal(response.status, 201, await response.clone().text())
  return response.json() as Promise<MapMusician>
}
async function download(fileId: string, userId?: string) {
  const access = await getLocalFileUrl(fileId)
  return downloadFile(await request(access.url, userId), context(fileId.slice(6)))
}

test('authenticated map list preserves full-image coordinates for builtins and persisted custom entries', async () => {
  assert.equal((await GET(await request('/api/map-musicians'))).status, 401)
  const before = CHINA_COMPOSERS.map(composer => composer.x)
  const entry = await create()
  assert.equal(entry.origin, 'custom')
  assert.equal(entry.teacher_id, teacher)
  assert.equal(entry.x, 62.5)
  assert.equal(entry.avatar, '')
  assert.equal(entry.years, '')
  const response = await GET(await request('/api/map-musicians', student))
  assert.equal(response.status, 200)
  const rows = await response.json() as MapMusician[]
  assert.equal(rows.length, CHINA_COMPOSERS.length + EUROPE_COMPOSERS.length + 1)
  for (const builtin of [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS]) {
    const row = rows.find(item => item.id === builtin.id)
    assert.equal(row?.origin, 'builtin')
    assert.equal(row?.x, builtin.x)
    assert.equal(row?.y, builtin.y)
    assert.equal(row?.teacher_id, null)
  }
  assert.deepEqual({ x: rows.find(row => row.id === entry.id)?.x, y: rows.find(row => row.id === entry.id)?.y }, { x: 62.5, y: 50 })
  assert.deepEqual(CHINA_COMPOSERS.map(composer => composer.x), before)
  const europe = await (await GET(await request('/api/map-musicians?map_kind=europe', student))).json() as MapMusician[]
  assert.equal(europe.length, EUROPE_COMPOSERS.length)
  assert.ok(europe.every(row => row.map_kind === 'europe'))
  assert.equal((await GET(await request('/api/map-musicians?map_kind=other', teacher))).status, 400)
  assert.equal((await createLocalDatabaseClient().from('map_musicians').select('name').eq('id', entry.id).single()).error, null)
})

test('writes require the creating teacher, builtins remain readonly and partial changes preserve untouched fields', async () => {
  assert.equal((await POST(await request('/api/map-musicians', undefined, draft()))).status, 401)
  assert.equal((await POST(await request('/api/map-musicians', student, draft()))).status, 403)
  const entry = await create({ ...draft(), years: '1900—1980', sources: [{ title: '教师资料来源', url: 'https://example.org/music' }] })
  for (const id of [entry.id, CHINA_COMPOSERS[0].id]) {
    assert.equal((await PATCH(await request(`/api/map-musicians/${id}`, otherTeacher, { name: '冒改' }), context(id))).status, 404)
    assert.equal((await DELETE(await request(`/api/map-musicians/${id}`, otherTeacher), context(id))).status, 404)
  }
  assert.equal((await PATCH(await request(`/api/map-musicians/${entry.id}`, student, { name: '冒改' }), context(entry.id))).status, 403)
  assert.equal((await PATCH(await request(`/api/map-musicians/${CHINA_COMPOSERS[0].id}`, teacher, { name: '改内置' }), context(CHINA_COMPOSERS[0].id))).status, 404)
  const changed = await PATCH(await request(`/api/map-musicians/${entry.id}`, teacher, { name: '新名称' }), context(entry.id))
  assert.equal(changed.status, 200, await changed.clone().text())
  const saved = await changed.json() as MapMusician
  assert.equal(saved.name, '新名称')
  for (const field of ['years', 'era', 'region', 'x', 'y', 'intro', 'works', 'note', 'sources', 'avatar_file_id'] as const) assert.deepEqual(saved[field], entry[field])
  assert.equal((await PATCH(await request(`/api/map-musicians/${entry.id}`, teacher, { map_kind: 'europe' }), context(entry.id))).status, 400)
  assert.equal((await DELETE(await request(`/api/map-musicians/${entry.id}`, teacher), context(entry.id))).status, 200)
  const rows = await (await GET(await request('/api/map-musicians', student))).json() as MapMusician[]
  assert.equal(rows.some(row => row.id === entry.id), false)
})

test('legacy China points retain their data until the owning teacher selects a point on the Natural Earth map', async () => {
  const revision = CHINA_MAP_REVISION
  const previousRevision = 'china-gs2023-2767'
  assert.notEqual(revision, previousRevision)
  const inserted = await createLocalDatabaseClient().from('map_musicians')
    .insert({ ...draft(), map_revision: previousRevision, teacher_id: teacher }).select('id').single()
  assert.equal(inserted.error, null)
  assert.ok(inserted.data && !Array.isArray(inserted.data))
  const id = inserted.data.id
  assert.ok(typeof id === 'string')
  const url = `/api/map-musicians/${id}`
  const update = async (fields: Record<string, unknown>) => PATCH(await request(url, teacher, fields, 'PATCH'), context(id))
  assert.equal((await update({ map_revision: revision })).status, 400)
  const renamed = await update({ name: '保留旧底图的人物资料' })
  assert.equal(renamed.status, 200)
  assert.equal((await renamed.json() as MapMusician).map_revision, previousRevision)
  const moved = await update({ x: 72, y: 63, map_revision: revision })
  assert.equal(moved.status, 200, await moved.clone().text())
  const rows = await (await GET(await request('/api/map-musicians?map_kind=china', student))).json() as MapMusician[]
  const point = rows.find(row => row.id === id)
  assert.deepEqual({ x: point?.x, y: point?.y, revision: point?.map_revision }, { x: 72, y: 63, revision })
  assert.ok(rows.filter(row => row.origin === 'builtin').every(row => row.map_revision === revision))
})

test('new Chinese locations and later coordinate changes require the current map revision', async () => {
  assert.equal((await POST(await request('/api/map-musicians', teacher, { ...draft(), map_revision: null }))).status, 400)
  const entry = await create()
  assert.equal(entry.map_revision, CHINA_MAP_REVISION)
  const url = `/api/map-musicians/${entry.id}`
  assert.equal((await PATCH(await request(url, teacher, { x: 30, y: 40, map_revision: null }, 'PATCH'), context(entry.id))).status, 400)
})

test('western map locations preserve legacy coordinates and persist the new geographic revision', async () => {
  const original = await create({ ...draft(), map_kind: 'europe', era: 'romantic', region: '巴黎', map_revision: null })
  const url = `/api/map-musicians/${original.id}`
  const patch = async (body: Record<string, unknown>) => PATCH(await request(url, teacher, body, 'PATCH'), context(original.id))
  const unchanged = await patch({ name: '更新人物资料' })
  assert.equal(unchanged.status, 200)
  assert.equal((await unchanged.json() as MapMusician).map_revision, null)
  const moved = await patch({ x: 75.5, y: 25.1, map_revision: WESTERN_MAP_REVISION })
  assert.equal(moved.status, 200)
  assert.equal((await moved.json() as MapMusician).map_revision, WESTERN_MAP_REVISION)
  assert.equal((await patch({ x: 30 })).status, 400)
  assert.equal((await patch({ x: 30, y: 40, map_revision: null })).status, 400)
  const fresh = await create({ ...draft(), map_kind: 'europe', era: 'modern20', region: '纽约', map_revision: WESTERN_MAP_REVISION, x: 43, y: 30 })
  const rows = await (await GET(await request('/api/map-musicians?map_kind=europe', student))).json() as MapMusician[]
  const saved = rows.find(person => person.id === fresh.id)
  assert.deepEqual({ x: saved?.x, y: saved?.y, revision: saved?.map_revision }, { x: 43, y: 30, revision: WESTERN_MAP_REVISION })
  assert.equal((await POST(await request('/api/map-musicians', teacher, { ...draft(), map_revision: WESTERN_MAP_REVISION }))).status, 400)
})

test('invalid map kind, era, required fields, point ranges and unsafe sources or avatar URLs are rejected', async () => {
  for (const fields of [{ name: ' ' }, { region: '' }, { intro: '' }, { map_kind: 'other' }, { era: 'romantic' }, { x: -1 }, { y: 101 }, { x: '30' }, { sources: [{ title: '来源', url: 'javascript:alert(1)' }] }, { sources: [{ title: '', url: 'https://example.org' }] }, { avatar: 'https://example.org/avatar.png' }]) {
    const response = await POST(await request('/api/map-musicians', teacher, { ...draft(), ...fields }))
    assert.equal(response.status, 400, JSON.stringify(fields))
  }
  const minimal = { name: '最少资料', region: '北京', intro: '只保留教师输入', era: 'modern', map_kind: 'china', map_revision: CHINA_MAP_REVISION, x: 50, y: 50 }
  const saved = await create(minimal)
  for (const field of ['years', 'works', 'note', 'avatar'] as const) assert.equal(saved[field], '')
  assert.deepEqual(saved.sources, [])
})

test('avatar ownership, trusted raster MIME and shared-reference cleanup protect private uploads', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082', 'hex')
  const avatar = await saveLocalFile(png, 'avatar.png', 'image/png', teacher)
  const privateFile = await saveLocalFile(png, 'private.png', 'image/png', otherTeacher)
  const pdf = await saveLocalFile(Buffer.from('%PDF-test'), 'spoof.png', 'application/pdf', teacher)
  const svg = await saveLocalFile(Buffer.from('<svg/>'), 'spoof.png', 'image/svg+xml', teacher)
  const fakePng = await saveLocalFile(Buffer.from('<svg/>'), 'spoof.png', 'image/png', teacher)
  for (const file of [privateFile, pdf, svg, fakePng]) assert.ok((await POST(await request('/api/map-musicians', teacher, { ...draft(), avatar_file_id: file.fileId }))).status >= 400)
  assert.equal((await download(avatar.fileId, student)).status, 404)
  const first = await create({ ...draft(), avatar_file_id: avatar.fileId })
  const second = await create({ ...draft(), avatar_file_id: avatar.fileId })
  assert.match(first.avatar, /^\/api\/files\//)
  assert.equal((await download(avatar.fileId, student)).status, 200)
  assert.equal((await download(avatar.fileId)).status, 401)
  assert.equal((await download(privateFile.fileId, student)).status, 404)
  assert.equal((await renewFile(await request(`/api/upload?file_id=${encodeURIComponent(avatar.fileId)}`, student))).status, 200)
  const changed = await PATCH(await request(`/api/map-musicians/${first.id}`, teacher, { avatar_file_id: null }), context(first.id))
  assert.equal((await changed.json() as MapMusician).avatar, '')
  assert.equal((await download(avatar.fileId, student)).status, 200)
  const access = await getLocalFileUrl(avatar.fileId)
  assert.equal((await DELETE(await request(`/api/map-musicians/${second.id}`, teacher), context(second.id))).status, 200)
  assert.equal((await downloadFile(await request(access.url, student), context(avatar.fileId.slice(6)))).status, 404)
  await assert.rejects(localFileMetadata(avatar.fileId))
  assert.equal((await download(privateFile.fileId, otherTeacher)).status, 200)
})

test('Coze avatars require the actor receipt and raster MIME, while an owned existing avatar can be retained', async t => {
  const db = createSupabaseServer()
  const user = { id: teacher, nickname: '教师', role: 'teacher' as const, class_name: null }
  await mockCozeBucket(t)
  const target = await uploadCozeFile(Buffer.from('avatar'), 'avatar.png', 'image/png', teacher)
  const denied = (error: unknown) => error instanceof ApiError && error.status >= 400
  await assert.rejects(validateMapAvatar(db, user, target), denied)
  await assert.rejects(validateMapAvatar(db, user, target, createScoreUploadReceipt({ fileId: target, ownerId: teacher, fileType: 'image/png' })), denied)
  await assert.rejects(validateMapAvatar(db, user, target, createScoreUploadReceipt({ fileId: target, ownerId: otherTeacher, fileType: 'image/png', purpose: 'map-avatar' })), denied)
  await assert.rejects(validateMapAvatar(db, user, target, createScoreUploadReceipt({ fileId: target, ownerId: teacher, fileType: 'image/svg+xml', purpose: 'map-avatar' })), denied)
  await validateMapAvatar(db, user, target, createScoreUploadReceipt({ fileId: target, ownerId: teacher, fileType: 'image/png', purpose: 'map-avatar' }))
  const saved = await db.from('map_musicians').insert({ ...draft(), avatar_file_id: target, teacher_id: teacher }).select().single()
  assert.equal(saved.error, null)
  await validateMapAvatar(db, user, target)
})

test('missing local avatar does not hide any musician or builtin from the map list', async () => {
  const avatar = await saveLocalFile(Buffer.from('89504e470d0a1a0a', 'hex'), 'missing.png', 'image/png', teacher)
  const db = createLocalDatabaseClient()
  for (const id of ['missing-avatar-one', 'missing-avatar-two']) {
    assert.equal((await db.from('map_musicians').insert({ ...draft(), id, avatar_file_id: avatar.fileId, teacher_id: teacher })).error, null)
  }
  await deleteLocalFile(avatar.fileId)
  const response = await GET(await request('/api/map-musicians', student))
  assert.equal(response.status, 200, await response.clone().text())
  const rows = await response.json() as MapMusician[]
  assert.equal(rows.length, CHINA_COMPOSERS.length + EUROPE_COMPOSERS.length + 2)
  assert.ok(rows.filter(row => row.origin === 'custom').every(row => row.avatar === ''))
})

test('Coze signing errors are cached per file and fall back to initials while other portraits remain available', async t => {
  const bucket = await mockCozeBucket(t)
  const missing = await uploadCozeFile(Buffer.from('portrait'), 'missing.png', 'image/png', teacher)
  const available = await uploadCozeFile(Buffer.from('portrait'), 'available.png', 'image/png', teacher)
  bucket.files.delete(missing.slice(5))
  const db = createLocalDatabaseClient()
  for (const [id, fileId] of [['remote-one', missing], ['remote-two', missing], ['remote-three', available]]) {
    assert.equal((await db.from('map_musicians').insert({ ...draft(), id, avatar_file_id: fileId, teacher_id: teacher })).error, null)
  }
  const response = await GET(await request('/api/map-musicians', student))
  assert.equal(response.status, 200, await response.clone().text())
  const rows = await response.json() as MapMusician[]
  assert.equal(rows.find(row => row.id === 'remote-one')?.avatar, '')
  assert.equal(rows.find(row => row.id === 'remote-two')?.avatar, '')
  assert.equal(rows.find(row => row.id === 'remote-three')?.avatar, `https://signed.invalid/${available.slice(5)}`)
  assert.equal(rows.filter(row => row.origin === 'builtin').length, CHINA_COMPOSERS.length + EUROPE_COMPOSERS.length)
  assert.equal(bucket.signatures.filter(key => key === missing.slice(5)).length, 1)
})

test('a committed avatar replacement returns success with a cleanup warning instead of inviting a repeated write', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010804000000b51c0c020000000b4944415478da6364f80f00010501012718e3660000000049454e44ae426082', 'hex')
  const avatar = await saveLocalFile(png, 'avatar.png', 'image/png', teacher)
  const entry = await create({ ...draft(), avatar_file_id: avatar.fileId })
  const metadataPath = path.join(directory, 'uploads', `${avatar.fileId.slice(6)}.json`)
  renameSync(metadataPath, `${metadataPath}.backup`)
  mkdirSync(metadataPath)
  const response = await PATCH(await request(`/api/map-musicians/${entry.id}`, teacher, { avatar_file_id: null }), context(entry.id))
  assert.equal(response.status, 200)
  const saved = await response.json() as MapMusician & { warning?: string }
  assert.equal(saved.avatar_file_id, null)
  assert.match(saved.warning ?? '', /资料已保存.*清理失败/)
  assert.deepEqual((await createLocalDatabaseClient().from('map_musicians').select('avatar_file_id').eq('id', entry.id).single()).data, { avatar_file_id: null })
})

test('teacher map corrections persist only in the chosen teaching class', async () => {
  const db = createLocalDatabaseClient()
  const room = '00000000-0000-4000-8000-000000000019'
  assert.equal((await db.from('classes').insert({ id: room, name: '地图示例班', join_code: 'ABCD2345', teacher_id: teacher })).error, null)
  const point = { x: 12, y: 34, class_id: room, label: '德国波恩' }
  const url = '/api/map-musicians/beethoven/location'
  for (const id of [student, otherTeacher]) {
    assert.equal((await correctLocation(await request(url, id, point, 'PUT'), context('beethoven'))).status, 403)
  }
  const saved = await correctLocation(await request(url, teacher, point, 'PUT'), context('beethoven'))
  assert.equal(saved.status, 200, await saved.clone().text())
  async function musician(viewer: string, query = '') {
    const response = await GET(await request('/api/map-musicians' + query, viewer))
    assert.equal(response.status, 200)
    return ((await response.json()) as MapMusician[]).find(row => row.id === 'beethoven')!
  }
  assert.equal((await musician(teacher, '?class_id=' + room)).correctedLocation, point.label)
  assert.equal((await musician(teacher)).correctedLocation, undefined)
  assert.equal((await musician(student, '?class_id=' + room)).correctedLocation, undefined)
  assert.equal((await db.from('profiles').update({ class_name: '地图示例班' }).eq('id', student)).error, null)
  assert.equal((await musician(student)).x, 12)
})
