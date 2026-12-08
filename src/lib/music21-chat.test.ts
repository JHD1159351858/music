import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { LLMClient, type Message } from 'coze-coding-dev-sdk'
import { POST } from '../app/api/chat/route'
import { AUTH_SESSION_COOKIE, signAuthToken } from './auth-session'
import { createScoreAnalysisReceipt } from './score-analysis-receipt'
import { createLocalDatabaseClient } from './local-database'

test('verified music21 results unlock grounded chat without course entries; forged results do not', async t => {
  const keys = ['ZHIYIN_DATA_DIR', 'ZHIYIN_STORAGE_MODE', 'ZHIYIN_SESSION_SECRET', 'ZHIYIN_STUDENT_TEST_MODE', 'COZE_API_TOKEN'] as const
  const before = Object.fromEntries(keys.map(key => [key, process.env[key]]))
  const directory = mkdtempSync(path.join(tmpdir(), 'zhiyin-music21-chat-'))
  const prompts: string[] = []
  t.mock.method(LLMClient.prototype, 'stream', async function* (messages: Message[]) {
    const system = messages.find(message => message.role === 'system')?.content
    prompts.push(typeof system === 'string' ? system : '')
    yield { content: '第2小节读取到 G4，这是谱面数据。' } as never
  })
  process.env.ZHIYIN_DATA_DIR = directory
  process.env.ZHIYIN_STORAGE_MODE = 'local'
  process.env.ZHIYIN_STUDENT_TEST_MODE = 'false'
  process.env.ZHIYIN_SESSION_SECRET = 'isolated-music21-chat-test-secret-at-least-32'
  process.env.COZE_API_TOKEN = 'local-fixture'
  const owner = 's0000000-0000-0000-0000-000000000001'
  try {
    const analysis = {
      title: null, composer: null, key: null, range: 'C4 — G4（7半音）', noteCount: 2, chordColor: null,
      pitchHistogram: { C: 1, G: 1 }, pitchSequence: [{ index: 1, midi: 60, note: 'C4' }, { index: 2, midi: 67, note: 'G4' }],
      summary: '实际音符', background: null, workBackground: null, composerBackground: null, creationYear: null, period: null, melody: null, provenance: 'musicxml', warnings: [],
      music21: { version: '10.5.1', partCount: 1, measureCount: 2, restCount: 0, timeSignatures: ['4/4'], tempos: [], declaredKeys: [], estimatedKey: null,
        notes: [{ index: 1, midi: 60, note: 'C4', part: '钢琴', measure: 1, beat: 1, offset: 0, duration: 1, voice: null }, { index: 2, midi: 67, note: 'G4', part: '钢琴', measure: 2, beat: 1, offset: 4, duration: 1, voice: null }], chords: [] },
    }
    const signed = { ...analysis, analysisReceipt: createScoreAnalysisReceipt(analysis, owner) }
    const cookie = `${AUTH_SESSION_COOKIE}=${await signAuthToken({ kind: 'session', userId: owner, role: 'student', expiresAt: Date.now() + 60000 })}`
    const chat = (value: Record<string, unknown>) => POST(new Request('http://localhost/api/chat', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: '第2小节有什么音符？' }], context: { kind: 'score', analysis: value } }) }))
    const response = await chat(signed)
    const content = await response.text()
    assert.equal(response.status, 200)
    assert.match(content, /第2小节读取到 G4/)
    assert.match(content, /music21/)
    assert.equal(prompts.length, 1)
    assert.match(prompts[0], /music21|谱面/)
    assert.match(prompts[0], /G4/)
    assert.match(prompts[0], /史实|背景/)
    assert.doesNotMatch(prompts[0], /analysisReceipt|ownerId|s0000000|ZHIYIN/)
    const unsigned = await chat({ title: '未收录', noteCount: 999, provenance: 'image-model' })
    assert.match(await unsigned.text(), /第2小节读取到 G4/)
    assert.equal(prompts.length, 2)
    await createLocalDatabaseClient().from('course_knowledge').insert({ title: '第2小节', content: '教师收录的节拍说明。', keywords: ['第2小节'], teacher_id: 't0000000-0000-0000-0000-000000000001' })
    const stripped = await chat(analysis)
    assert.equal(stripped.status, 422)
    assert.equal(prompts.length, 2)
    const forged = await chat({ ...signed, noteCount: 999 })
    assert.equal(forged.status, 422)
    assert.equal(prompts.length, 2)
  } finally {
    for (const key of keys) {
      if (before[key] === undefined) delete process.env[key]
      else process.env[key] = before[key]
    }
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep))
    rmSync(directory, { recursive: true, force: true })
  }
})
