import { dbCheck, type TeachingClient } from './teaching-server'

export async function recordVisit(db: TeachingClient, studentId: string, kind: 'assistant' | 'map', key: string) {
  const visitDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' })
  const result = await db.from('student_visits').upsert({ user_id: studentId, kind, visit_key: key, visit_date: visitDate }, { onConflict: 'user_id,kind,visit_key', ignoreDuplicates: true })
  dbCheck(result.error)
}

export async function countVisits(db: TeachingClient, from: string, to: string, studentIds: Set<string>) {
  const groups = { assistant: { ids: new Set<string>(), visits: 0 }, map: { ids: new Set<string>(), visits: 0 } }
  for (let offset = 0; ; offset += 1000) {
    const page = await db.from('student_visits').select('id,user_id,kind').gte('visit_date', from).lte('visit_date', to).order('id').range(offset, offset + 999)
    dbCheck(page.error)
    for (const row of page.data ?? []) {
      if (!studentIds.has(row.user_id) || (row.kind !== 'assistant' && row.kind !== 'map')) continue
      const group = groups[row.kind as 'assistant' | 'map']
      group.visits++
      group.ids.add(row.user_id)
    }
    if (!page.data || page.data.length < 1000) break
  }
  return { assistant: { students: groups.assistant.ids.size, visits: groups.assistant.visits }, map: { students: groups.map.ids.size, visits: groups.map.visits } }
}
