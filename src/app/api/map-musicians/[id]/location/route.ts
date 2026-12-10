import { NextResponse } from 'next/server'
import { actor, apiRoute, ApiError, dbCheck, readJson, teacher } from '@/lib/teaching-server'
import { correctedPoint, mapClassId } from '@/lib/map-locations'
import { findMapMusician } from '@/lib/map-musicians'

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return apiRoute(async () => {
    const raw = await readJson(request)
    const { supabase, user } = await actor(request, raw)
    teacher(user)
    const point = correctedPoint.parse(raw)
    const classId = await mapClassId(supabase, user, point.class_id)
    const { id } = await params
    if (!await findMapMusician(supabase, id)) throw new ApiError('未找到音乐家', 404)
    const result = await supabase.from('map_locations').upsert({ ...point, class_id: classId, musician_id: id }, { onConflict: 'class_id,musician_id' })
    dbCheck(result.error)
    return NextResponse.json({ ok: true })
  })
}
