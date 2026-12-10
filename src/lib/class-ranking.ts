import { ApiError, dbCheck, type TeachingClient } from './teaching-server'
import type { TeachingProfile } from './teaching-types'

async function rankingClass(db: TeachingClient, user: TeachingProfile) {
  if (!user.class_name) return null
  const row = await db.from('classes').select('id,name').eq('name', user.class_name).maybeSingle()
  dbCheck(row.error)
  return row.data as { id: string; name: string } | null
}

export async function setRankingSharing(db: TeachingClient, user: TeachingProfile, share: boolean) {
  if (user.role !== 'student') throw new ApiError('仅学生可设置公开排名', 403)
  const classroom = await rankingClass(db, user)
  if (share && !classroom) throw new ApiError('请先加入教学班', 409)
  let update = db.from('profiles').update({ ranking_class_id: share ? classroom?.id : null }).eq('id', user.id)
  if (share && classroom) update = update.eq('class_name', classroom.name)
  const saved = await update.select('id').maybeSingle()
  dbCheck(saved.error)
  if (!saved.data) throw new ApiError('班级已变更，请刷新后再试', 409)
}

export async function publicClassRanking(db: TeachingClient, user: TeachingProfile, from: string, to: string) {
  const classroom = await rankingClass(db, user)
  const empty = { available: Boolean(classroom), shared: false, ranking: [] }
  if (!classroom) return empty
  const optIn = await db.from('profiles').select('id').eq('id', user.id).eq('class_name', classroom.name).eq('ranking_class_id', classroom.id).maybeSingle()
  dbCheck(optIn.error)
  if (!optIn.data) return empty
  const results: { nickname: string; seconds: number }[] = []
  for (let offset = 0; ; offset += 80) {
    const peers = await db.from('profiles').select('id,nickname').eq('role', 'student').eq('class_name', classroom.name).eq('ranking_class_id', classroom.id).order('id').range(offset, offset + 79)
    dbCheck(peers.error)
    if (!peers.data?.length) break
    const sums = new Map<string, number>(peers.data.map(peer => [peer.id, 0]))
    for (let first = 0; ; first += 1000) {
      const page = await db.from('practice_records').select('id,user_id,duration_seconds').in('user_id', [...sums.keys()]).gte('practice_date', from).lte('practice_date', to).order('id').range(first, first + 999)
      dbCheck(page.error)
      for (const record of page.data ?? []) sums.set(record.user_id, (sums.get(record.user_id) ?? 0) + record.duration_seconds)
      if (!page.data || page.data.length < 1000) break
    }
    for (const peer of peers.data) results.push({ nickname: peer.nickname, seconds: sums.get(peer.id) ?? 0 })
    if (peers.data.length < 80) break
  }
  return { available: true, shared: true, ranking: results.sort((a, b) => b.seconds - a.seconds || a.nickname.localeCompare(b.nickname, 'zh-CN')) }
}
