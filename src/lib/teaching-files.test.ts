import assert from 'node:assert/strict'
import test from 'node:test'
import { mockCozeBucket } from '@/test/coze-storage-fixture'
import { uploadCozeFile } from './coze-files'
import { ApiError } from './teaching-server'
import { getTeachingFileUrl, refreshPracticeFiles, refreshScoreFiles, refreshSubmissionFiles } from './teaching-files'

test('没有 fileId 的旧文件保留 URL，不发起存储请求', async t => {
  const bucket = await mockCozeBucket(t)
  const scores = [{ image_url: '/old-score.png', file_id: null }]
  const records = [{ audio_url: '/old-audio.webm', audio_file_id: null }]
  const submissions = [{ audio_url: '/old-audio.webm', video_url: '/old-video.mp4', practice_records: records[0] }]
  assert.equal(await refreshScoreFiles(scores), scores)
  assert.equal(await refreshPracticeFiles(records), records)
  assert.equal(await refreshSubmissionFiles(submissions), submissions)
  assert.deepEqual(bucket.signatures, [])
})

test('旧平台 ID 与可用的 Coze 文件混排时保留记录，只有 Coze 文件续签', async t => {
  const bucket = await mockCozeBucket(t)
  const available = await uploadCozeFile(Buffer.from('piano'), '谱页.png', 'image/png', 'student')
  const legacy = 'old-provider-id'
  const inputs = [{ file_id: legacy, image_url: '/expired.png' }, { file_id: available, image_url: null }]
  const pages = await refreshScoreFiles(inputs)
  assert.equal(pages[0].file_id, legacy)
  assert.ok(!pages[0].image_url)
  assert.equal(pages[1].image_url, `https://signed.invalid/${available.slice(5)}`)
  const [record] = await refreshPracticeFiles([{ audio_file_id: legacy, audio_url: '/expired.webm' }])
  assert.equal(record.audio_file_id, legacy)
  assert.ok(!record.audio_url)
  const [submission] = await refreshSubmissionFiles([{ audio_file_id: legacy, audio_url: '/expired.webm', video_file_id: legacy, video_url: '/expired.mp4', practice_records: record }])
  assert.ok(!submission.audio_url && !submission.video_url && !submission.practice_records?.audio_url)
  await assert.rejects(getTeachingFileUrl(legacy), (err: unknown) => err instanceof ApiError && err.status === 410)
  assert.deepEqual(bucket.signatures, [available.slice(5)])
})

test('Coze 文件缺少桶配置时返回 503，不返回过期链接', async t => {
  await mockCozeBucket(t)
  const fileId = await uploadCozeFile(Buffer.from('audio'), '练习.webm', 'audio/webm', 'student')
  delete process.env.COZE_BUCKET_NAME
  delete process.env.COZE_BUCKET_ENDPOINT_URL
  const unavailable = (error: unknown) => error instanceof ApiError && error.status === 503
  await assert.rejects(refreshScoreFiles([{ file_id: fileId, image_url: '/expired.png' }]), unavailable)
  await assert.rejects(refreshPracticeFiles([{ audio_file_id: fileId, audio_url: '/expired.webm' }]), unavailable)
  await assert.rejects(refreshSubmissionFiles([{ practice_records: { audio_file_id: fileId, audio_url: '/expired.webm' } }]), unavailable)
})

test('通过 Coze SDK 续签提交音视频及关联记录，去重且最多四个并发请求', async t => {
  const bucket = await mockCozeBucket(t)
  const [a1, v1, a2, v2, a3, a4] = await Promise.all(['a1.webm', 'v1.mp4', 'a2.webm', 'v2.mp4', 'a3.webm', 'a4.webm'].map(name =>
    uploadCozeFile(Buffer.from(name), name, name.endsWith('.mp4') ? 'video/mp4' : 'audio/webm', 'student')))
  const rows = [
    { audio_file_id: a1, audio_url: '/old-a1', video_file_id: v1, video_url: '/old-v1', practice_records: { audio_file_id: a1, audio_url: '/old-a1' } },
    { audio_file_id: a2, audio_url: '/old-a2', video_file_id: v2, video_url: '/old-v2', practice_records: { audio_file_id: a3, audio_url: '/old-a3' } },
    { audio_file_id: a4, audio_url: '/old-a4', video_file_id: null, video_url: null, practice_records: null },
  ]
  const refreshed = await refreshSubmissionFiles(rows)
  assert.equal(bucket.signatures.length, 6)
  assert.equal(new Set(bucket.signatures).size, 6)
  assert.ok(bucket.peak > 1 && bucket.peak <= 4)
  assert.equal(refreshed[0].audio_url, `https://signed.invalid/${a1.slice(5)}`)
  assert.equal(refreshed[0].video_url, `https://signed.invalid/${v1.slice(5)}`)
  assert.equal(refreshed[1].practice_records?.audio_url, `https://signed.invalid/${a3.slice(5)}`)
  assert.equal(rows[0].audio_url, '/old-a1')
})
