import type { PracticeRecord, PracticeTask, TaskSubmission } from '@/lib/teaching-types'

export interface PracticeLoopFeedback {
  task: PracticeTask
  submission: TaskSubmission
  practice: PracticeRecord | null
}

export interface PracticeLoopSnapshot {
  latestPractice: PracticeRecord | null
  latestPracticeHref: string
  latestFeedback: PracticeLoopFeedback | null
  latestFeedbackHref: string
}

function timestamp(value: string | null | undefined): number {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? 0 : parsed
}

function scoreHref(scoreId: string | null | undefined, fallback: string): string {
  return scoreId ? `/practice/session/${encodeURIComponent(scoreId)}` : fallback
}

export function buildPracticeLoopSnapshot(records: PracticeRecord[], tasks: PracticeTask[]): PracticeLoopSnapshot {
  const latestPractice = [...records].sort((left, right) => timestamp(right.started_at) - timestamp(left.started_at))[0] ?? null
  const recordsById = new Map(records.map(record => [record.id, record]))
  const reviewed = tasks.flatMap(task => {
    const submission = task.my_submission
    return submission?.reviewed_at ? [{ task, submission }] : []
  }).sort((left, right) => timestamp(right.submission.reviewed_at) - timestamp(left.submission.reviewed_at))[0] ?? null

  const feedbackPractice = reviewed?.submission.practice_record_id
    ? recordsById.get(reviewed.submission.practice_record_id) ?? null
    : null
  const latestFeedback = reviewed ? { ...reviewed, practice: feedbackPractice } : null
  const feedbackScoreId = feedbackPractice?.score_id ?? reviewed?.task.assigned_score_id ?? reviewed?.task.score?.id

  return {
    latestPractice,
    latestPracticeHref: scoreHref(latestPractice?.score_id, '/practice'),
    latestFeedback,
    latestFeedbackHref: scoreHref(feedbackScoreId, reviewed ? `/tasks/${encodeURIComponent(reviewed.task.id)}` : '/tasks'),
  }
}
