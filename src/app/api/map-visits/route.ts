import { z } from 'zod'
import { actor, apiRoute, ApiError, readJson } from '@/lib/teaching-server'
import { recordVisit } from '@/lib/student-activity'

export async function POST(request: Request) {
  return apiRoute(async () => {
    const { user, supabase } = await actor(request)
    if (user.role !== 'student') throw new ApiError('仅统计学生访问', 403)
    const { key } = z.object({ key: z.uuid() }).parse(await readJson(request))
    await recordVisit(supabase, user.id, 'map', key)
    return new Response(null, { status: 204 })
  })
}
