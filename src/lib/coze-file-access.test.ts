import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { PATCH } from '@/app/api/map-musicians/[id]/route'
import { mockCozeBucket } from '@/test/coze-storage-fixture'
import { AUTH_SESSION_COOKIE, signAuthToken } from './auth-session'
import { uploadCozeFile } from './coze-files'
import { createSupabaseServer } from './supabase-server'
import { ApiError, canAccessTeachingFile, validateFileReference } from './teaching-server'
import type { TeachingProfile } from './teaching-types'

const student: TeachingProfile = { id: 's0000000-0000-0000-0000-000000000001', nickname: '学生', role: 'student', class_name: null }
const teacher: TeachingProfile = { id: 't0000000-0000-0000-0000-000000000001', nickname: '教师', role: 'teacher', class_name: null }

function setupDatabase(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'zhiyin-coze-access-'))
  const settings = { ZHIYIN_DATA_DIR: directory, ZHIYIN_STORAGE_MODE: 'local', ZHIYIN_STUDENT_TEST_MODE: 'false' }
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (previous === undefined) delete process.env[key]
      else process.env[key] = previous
    })
  }
  t.after(() => rmSync(directory, { recursive: true, force: true }))
}

test('Coze 媒体限上传者绑定，授权的课堂文件仍可读取', async t => {
  setupDatabase(t)
  await mockCozeBucket(t)
  const db = createSupabaseServer()
  const recording = await uploadCozeFile(Buffer.from('fixture'), '练习.mp3', 'audio/mpeg', student.id)
  assert.equal(await validateFileReference(db, student, recording), null)
  await assert.rejects(validateFileReference(db, teacher, recording), (error: unknown) => error instanceof ApiError && error.status === 403)
  assert.equal(await canAccessTeachingFile(db, student, recording), true)
  assert.equal(await canAccessTeachingFile(db, teacher, recording), false)
  const inserted = await db.from('practice_records').insert({ user_id: student.id, piece_title: '练习', source: 'student', practice_date: '2026-12-01', started_at: '2026-12-01T00:00:00Z', duration_seconds: 10, audio_file_id: recording })
  assert.equal(inserted.error, null)
  assert.equal(await canAccessTeachingFile(db, teacher, recording), true)
})

test('编辑带旧头像的人物资料可保留原文件编号', async t => {
  setupDatabase(t)
  const db = createSupabaseServer()
  const existing = await db.from('map_musicians').insert({ name: '旧资料', era: 'modern', region: '上海', x: 50, y: 50, map_kind: 'china', intro: '简介', avatar_file_id: 'old-avatar-id', teacher_id: teacher.id }).select('id').single()
  assert.equal(existing.error, null)
  const id: string = existing.data!.id
  const token = await signAuthToken({ kind: 'session', userId: teacher.id, role: teacher.role, expiresAt: Date.now() + 60_000 })
  const response = await PATCH(new Request(`http://localhost/api/map-musicians/${id}`, {
    method: 'PATCH', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ intro: '修订后的简介' }),
  }), { params: Promise.resolve({ id }) })
  assert.equal(response.status, 200, await response.clone().text())
  const row = await response.json()
  assert.equal(row.intro, '修订后的简介')
  assert.equal(row.avatar_file_id, 'old-avatar-id')
  assert.equal(row.avatar, '')
})
