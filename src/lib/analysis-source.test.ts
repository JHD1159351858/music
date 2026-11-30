import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test, type TestContext } from 'node:test'
import { LLMClient } from 'coder-coding-dev-sdk'
import { AUTH_SESSION_COOKIE, signAuthToken } from './auth-session'
import { createSupabaseServer } from './supabase-server'
import { saveAnalysisHistory, getAnalysisHistoryResult, saveHistoryGuide } from './analysis-history'
import { parseNotation } from './score-analysis'
import { baselineScoreGuide } from './score-guide'

const owner = 's0000000-0000-0000-0000-000000000001'
const other = 's0000000-0000-0000-0000-000000000002'
const abc = 'X:1\nT:私有原谱\nM:4/4\nK:C\nC D E F | G2 G2 |'

function isolate(t: TestContext) {
  const directory = mkdtempSync(path.join(tmpdir(), 'zhiyin-analysis-source-'))
  for (const [key, value] of Object.entries({
    ZHIYIN_DATA_DIR: directory, ZHIYIN_STORAGE_MODE: 'local', ZHIYIN_STUDENT_TEST_MODE: 'false',
    ZHIYIN_SESSION_SECRET: 'isolated-analysis-source-secret-at-least-32',
  })) {
    const old = process.env[key]
    process.env[key] = value
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old })
  }
  t.after(() => {
    assert.ok(path.resolve(directory).startsWith(path.resolve(tmpdir()) + path.sep))
    rmSync(directory, { recursive: true, force: true })
  })
  return createSupabaseServer()
}

async function request(id: string, userId = owner) {
  const token = await signAuthToken({ kind: 'session', userId, role: 'student', expiresAt: Date.now() + 60000 })
  return new Request(`http://localhost/api/analysis/history/${id}/source`, { headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}` } })
}

test('source is saved privately, survives guide updates, and old history remains readable', async t => {
  const db = isolate(t)
  assert.ok(existsSync(path.join(process.cwd(), 'src/app/api/analysis/history/[id]/source/route.ts')), '缺少私有原谱读取接口')
  const { POST } = await import('../app/api/analysis/route')
  const token = await signAuthToken({ kind: 'session', userId: owner, role: 'student', expiresAt: Date.now() + 60000 })
  const parsed = await (await POST(new Request('http://localhost/api/analysis', {
    method: 'POST', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'text', notation: abc }),
  }))).json() as { historyId: string; scoreSource?: { format: string }; sourceContent?: string }
  assert.equal(parsed.scoreSource?.format, 'abc')
  assert.equal(parsed.sourceContent, undefined)
  const { GET } = await import('../app/api/analysis/history/[id]/source/route')
  const context = { params: Promise.resolve({ id: parsed.historyId }) }
  const original = await GET(await request(parsed.historyId), context)
  assert.equal(original.status, 200)
  assert.match(original.headers.get('cache-control') ?? '', /private.*no-store/)
  assert.equal((await original.json() as { content: string }).content, abc)
  const result = await getAnalysisHistoryResult(db, owner, parsed.historyId)
  assert.equal('sourceContent' in result, false)
  await saveHistoryGuide(db, owner, result, baselineScoreGuide(result))
  assert.equal((await (await GET(await request(parsed.historyId), context)).json() as { content: string }).content, abc)
  assert.equal((await GET(await request(parsed.historyId, other), context)).status, 404)
  const legacy = await saveAnalysisHistory(db, owner, parseNotation(abc))
  assert.equal((await GET(await request(legacy), { params: Promise.resolve({ id: legacy }) })).status, 404)
  assert.equal((await getAnalysisHistoryResult(db, owner, legacy)).title, '私有原谱')
})

test('public link import rejects credentials and private hosts before a browser request', async () => {
  assert.ok(existsSync(path.join(process.cwd(), 'src/lib/analysis-source.ts')), '缺少链接输入约束')
  const { publicScoreLink } = await import('./analysis-source')
  for (const url of [
    'http://example.org/score.xml', 'https://localhost/score.xml', 'https://127.0.0.1/score.xml',
    'https://10.0.0.2/score.xml', 'https://192.168.0.1/score.xml', 'https://[::1]/score.xml',
    'https://[::ffff:127.0.0.1]/score.xml', 'https://user:password@example.org/score.xml',
  ]) assert.throws(() => publicScoreLink(url), /公开|HTTPS/)
  assert.equal(publicScoreLink('https://scores.example.org/score.musicxml').hostname, 'scores.example.org')
})

test('image recognition keeps the original image in the private source route', async t => {
  isolate(t)
  t.mock.method(LLMClient.prototype, 'invoke', async () => ({
    content: JSON.stringify({ title: '图片谱例', notes: [{ step: 'C', octave: 4, alter: 0 }] }),
  }))
  const oldKey = process.env.CODER_CODING_API_KEY
  process.env.CODER_CODING_API_KEY = 'isolated-image-model-fixture'
  t.after(() => { if (oldKey === undefined) delete process.env.CODER_CODING_API_KEY; else process.env.CODER_CODING_API_KEY = oldKey })
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII='
  const { POST } = await import('../app/api/analysis/route')
  const token = await signAuthToken({ kind: 'session', userId: owner, role: 'student', expiresAt: Date.now() + 60000 })
  const response = await POST(new Request('http://localhost/api/analysis', {
    method: 'POST', headers: { cookie: `${AUTH_SESSION_COOKIE}=${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'image', image, fileName: '原谱.png' }),
  }))
  assert.equal(response.status, 200)
  const parsed = await response.json() as { historyId: string; scoreSource: { format: string } }
  assert.equal(parsed.scoreSource.format, 'image')
  const { GET } = await import('../app/api/analysis/history/[id]/source/route')
  const source = await GET(await request(parsed.historyId), { params: Promise.resolve({ id: parsed.historyId }) })
  assert.equal((await source.json() as { content: string }).content, image)
})

test('link import keeps browser-only CORS requests bounded and does not send credentials', async t => {
  const { fetchScoreLink, MAX_ANALYSIS_SOURCE_BYTES } = await import('./analysis-source')
  const options: RequestInit[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string | URL | Request, init?: RequestInit) => {
    options.push(init ?? {})
    return new Response(abc, { headers: { 'content-type': 'text/plain' } })
  })
  const source = await fetchScoreLink('https://scores.example.org/song.abc', new AbortController().signal)
  assert.equal(await source.text(), abc)
  assert.equal(source.name, 'song.abc')
  assert.equal(options[0].credentials, 'omit')
  assert.equal(options[0].redirect, 'error')
  assert.equal(options[0].mode, 'cors')
  t.mock.method(globalThis, 'fetch', async () => new Response('oversized', { headers: { 'content-length': String(MAX_ANALYSIS_SOURCE_BYTES + 1) } }))
  await assert.rejects(() => fetchScoreLink('https://scores.example.org/song.abc', new AbortController().signal), /8 MiB/)
})
