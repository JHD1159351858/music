import { NextResponse } from 'next/server'
import { actor, apiRoute, ApiError } from '@/lib/teaching-server'
import { getTeachingFileUrl } from '@/lib/teaching-files'
import { clearFinalizeState, readFinalizeState } from '@/lib/upload-chunks'

const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

export async function GET(request: Request) {
  return apiRoute(async () => {
    const url = new URL(request.url)
    const uploadId = url.searchParams.get('upload_id')?.trim() ?? ''
    if (!UPLOAD_ID_PATTERN.test(uploadId)) throw new ApiError('录音上传编号无效')
    const { user } = await actor(request, { user_id: url.searchParams.get('user_id') })
    const state = readFinalizeState(user.id, uploadId)
    if (!state) throw new ApiError('录音上传已中断，请重试保存', 404)
    if (state.state === 'running') return NextResponse.json({ state: 'running' })
    if (state.state === 'failed') {
      clearFinalizeState(user.id, uploadId)
      throw new ApiError(state.error, 502)
    }
    clearFinalizeState(user.id, uploadId)
    return NextResponse.json({ state: 'done', ...await getTeachingFileUrl(state.fileId) })
  })
}
