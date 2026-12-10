import { NextResponse } from 'next/server'
import { actor, apiRoute, ApiError, dbCheck, readJson, teacher } from '@/lib/teaching-server'
import { allMapMusicians, customMapMusician, mapMusicianSchema, validateMapAvatar, type MapMusicianRow } from '@/lib/map-musicians'
import { getTeachingFileUrl } from '@/lib/teaching-files'
import { CHINA_MAP_REVISION } from '@/lib/map-musician-types'

import { mapClassId, withMapLocations } from '@/lib/map-locations'

export async function GET(request: Request) {
  return apiRoute(async () => {
    const { supabase, user } = await actor(request)
    const kind = new URL(request.url).searchParams.get('map_kind')
    if (kind !== null && kind !== 'china' && kind !== 'europe') throw new ApiError('地图类型无效')
    const classId = await mapClassId(supabase, user, new URL(request.url).searchParams.get('class_id'))
    const people = await allMapMusicians(supabase, kind ?? undefined)
    return NextResponse.json(await withMapLocations(supabase, people, classId))
  })
}
export async function POST(request: Request) {
  return apiRoute(async () => {
    const raw = await readJson(request)
    const { user, supabase } = await actor(request, raw)
    teacher(user)
    const body = mapMusicianSchema.parse(raw)
    if (body.map_kind === 'china' && body.map_revision !== CHINA_MAP_REVISION) {
      throw new ApiError('请在当前中国地图上选择点位')
    }
    await validateMapAvatar(supabase, user, body.avatar_file_id, body.avatar_receipt)
    const avatar = body.avatar_file_id ? (await getTeachingFileUrl(body.avatar_file_id)).url : ''
    const values = { ...body }
    Reflect.deleteProperty(values, 'avatar_receipt')
    const result = await supabase.from('map_musicians').insert({ ...values, teacher_id: user.id }).select().single()
    dbCheck(result.error)
    return NextResponse.json(customMapMusician(result.data as MapMusicianRow, avatar), { status: 201 })
  })
}
