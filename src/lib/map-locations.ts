import { z } from 'zod'
import type { TeachingProfile } from './teaching-types'
import { ApiError, dbCheck, type TeachingClient } from './teaching-server'
import { CHINA_MAP_REVISION, WESTERN_FULL_MAP_REVISION, type MapMusician } from './map-musician-types'

export const correctedPoint = z.object({
  class_id: z.string().uuid(), label: z.string().trim().min(1, '请填写地图地点').max(160),
  x: z.number().finite().min(0).max(100), y: z.number().finite().min(0).max(100),
})

export async function mapClassId(db: TeachingClient, user: TeachingProfile, requested: string | null) {
  if (user.role === 'teacher' ? !requested : !user.class_name) return null
  let query = db.from('classes').select('id')
  query = user.role === 'teacher' ? query.eq('id', requested).eq('teacher_id', user.id) : query.eq('name', user.class_name)
  const result = await query.maybeSingle()
  dbCheck(result.error)
  if (!result.data && user.role === 'teacher') throw new ApiError('只能修改自己授课班级的地图', 403)
  return result.data?.id as string | undefined
}

interface Correction { musician_id: string; x: number; y: number; label: string }

export async function withMapLocations(db: TeachingClient, people: MapMusician[], classId?: string | null) {
  if (!classId || !people.length) return people
  const positions = new Map<string, Correction>()
  for (let offset = 0; ; offset += 500) {
    const result = await db.from('map_locations').select('musician_id,x,y,label').eq('class_id', classId).order('musician_id').range(offset, offset + 499)
    dbCheck(result.error)
    for (const point of (result.data ?? []) as Correction[]) positions.set(point.musician_id, point)
    if (!result.data || result.data.length < 500) break
  }
  return people.map(person => {
    const point = positions.get(person.id)
    return point ? { ...person, x: point.x, y: point.y, correctedLocation: point.label,
      map_revision: person.map_kind === 'china' ? CHINA_MAP_REVISION : WESTERN_FULL_MAP_REVISION } : person
  })
}
