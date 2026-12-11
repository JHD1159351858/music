import { NextResponse } from 'next/server'
import { actor, apiRoute, ApiError } from '@/lib/teaching-server'
import { diagnoseMusic21 } from '@/lib/music21-analysis'

export async function GET(request: Request) {
  return apiRoute(async () => {
    const { user } = await actor(request)
    if (user.role !== 'teacher') throw new ApiError('仅教师可查看解析环境诊断', 403)
    return NextResponse.json(diagnoseMusic21())
  })
}
