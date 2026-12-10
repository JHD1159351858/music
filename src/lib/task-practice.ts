import { dbCheck, type TeachingClient } from './teaching-server'
import type { PracticeTask } from './teaching-types'

export async function taskPracticeSeconds(supabase: TeachingClient, task: PracticeTask, studentId?: string): Promise<Record<string, number>> {
  const progress: Record<string, number> = Object.create(null)
  if (task.practice_minutes) {
    for (let offset = 0; ; offset += 1000) {
      let records = supabase.from('practice_records').select('id,user_id,started_at,duration_seconds').eq('task_id', task.id)
      if (studentId) records = records.eq('user_id', studentId)
      const page = await records.order('id').range(offset, offset + 999)
      dbCheck(page.error)
      for (const record of page.data ?? []) {
        const seconds = Math.min(record.duration_seconds, Math.floor((Date.parse(task.end_at) - Date.parse(record.started_at)) / 1000))
        progress[record.user_id] = (progress[record.user_id] ?? 0) + Math.max(0, seconds)
      }
      if (!page.data || page.data.length < 1000) break
    }
  }
  return progress
}
