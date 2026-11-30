import assert from 'node:assert/strict'
import test from 'node:test'
import type { PracticeRecord, PracticeTask } from '@/lib/teaching-types'
import { buildPracticeLoopSnapshot } from './practice-loop-data'

function record(values: Partial<PracticeRecord> & Pick<PracticeRecord, 'id' | 'score_id' | 'piece_title' | 'started_at'>): PracticeRecord {
  return {
    user_id: 'student-1',
    source: 'teacher',
    practice_date: values.started_at.slice(0, 10),
    duration_seconds: 600,
    pause_count: 0,
    audio_url: null,
    audio_file_id: null,
    created_at: values.started_at,
    ...values,
  }
}

function task(values: Pick<PracticeTask, 'id' | 'title' | 'assigned_score_id' | 'my_submission'>): PracticeTask {
  return {
    description: '',
    start_at: '2026-11-01T00:00:00Z',
    end_at: '2026-12-01T00:00:00Z',
    audience: 'all',
    target_classes: [],
    target_student_ids: [],
    score_mode: 'fixed',
    score_id: values.assigned_score_id ?? null,
    requirements: { audio: 'optional', record: 'optional', video: 'off' },
    closed: false,
    teacher_id: 'teacher-1',
    created_at: '2026-11-01T00:00:00Z',
    ...values,
  }
}

test('selects the latest personal practice and keeps its score route', () => {
  const snapshot = buildPracticeLoopSnapshot([
    record({ id: 'older', score_id: 'score-a', piece_title: '旧曲', started_at: '2026-11-20T08:00:00Z' }),
    record({ id: 'latest', score_id: 'score-b', piece_title: '新曲', started_at: '2026-11-22T08:00:00Z' }),
  ], [])

  assert.equal(snapshot.latestPractice?.id, 'latest')
  assert.equal(snapshot.latestPracticeHref, '/practice/session/score-b')
})

test('uses only the latest reviewed teacher submission and links its matching score', () => {
  const records = [
    record({ id: 'record-a', score_id: 'score-a', piece_title: 'A', started_at: '2026-11-20T08:00:00Z' }),
    record({ id: 'record-b', score_id: 'score-b', piece_title: 'B', started_at: '2026-11-21T08:00:00Z' }),
  ]
  const snapshot = buildPracticeLoopSnapshot(records, [
    task({ id: 'pending', title: '待评任务', assigned_score_id: 'score-b', my_submission: { id: 'sub-pending', task_id: 'pending', student_id: 'student-1', audio_url: null, audio_file_id: null, video_url: null, video_file_id: null, practice_record_id: 'record-b', record_text: null, grade: null, feedback: null, reviewed_at: null, submitted_at: '2026-11-23T01:00:00Z' } }),
    task({ id: 'reviewed', title: '已评任务', assigned_score_id: 'fallback-score', my_submission: { id: 'sub-reviewed', task_id: 'reviewed', student_id: 'student-1', audio_url: null, audio_file_id: null, video_url: null, video_file_id: null, practice_record_id: 'record-a', record_text: null, grade: 93, feedback: '节奏更稳了。', reviewed_at: '2026-11-22T09:00:00Z', submitted_at: '2026-11-21T09:00:00Z' } }),
  ])

  assert.equal(snapshot.latestFeedback?.submission.feedback, '节奏更稳了。')
  assert.equal(snapshot.latestFeedbackHref, '/practice/session/score-a')
})

test('reports honest empty states instead of inventing practice or feedback', () => {
  const snapshot = buildPracticeLoopSnapshot([], [])

  assert.equal(snapshot.latestPractice, null)
  assert.equal(snapshot.latestFeedback, null)
  assert.equal(snapshot.latestPracticeHref, '/practice')
  assert.equal(snapshot.latestFeedbackHref, '/tasks')
})
