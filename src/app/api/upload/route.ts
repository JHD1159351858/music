import { NextResponse } from 'next/server'
import { actor, apiRoute, ApiError, canAccessTeachingFile, dbCheck, readJson, teacher } from '@/lib/teaching-server'
import { getTeachingFileUrl, removeUnusedTeachingFile } from '@/lib/teaching-files'
import { deleteCozeFile, getCozeFileUrl, uploadCozeFile, uploadCozeFileStream } from '@/lib/coze-files'
import { saveLocalFile } from '@/lib/local-files'
import { cozeFilesEnabled } from '@/lib/storage-mode'
import { createScoreUploadReceipt, verifyScoreUploadReceipt, type ScoreUploadPurpose } from '@/lib/score-upload-receipt'
import { rasterImageType } from '@/lib/raster-image'
import { MAX_SCORE_PAGES } from '@/lib/score-pages'
import { dropUploadSession, openUploadParts, receiveUploadChunk, setFinalizeState, UPLOAD_CHUNK_MAX_COUNT } from '@/lib/upload-chunks'

const MAX_FILE_SIZE = 100 * 1024 * 1024
const UPLOAD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const EXTENSION_TYPES: Record<string, string> = {
  pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
}

async function persistUpload(content: Buffer, name: string, type: string, userId: string, receiptPurpose?: ScoreUploadPurpose) {
  if (!cozeFilesEnabled()) {
    const uploaded = await saveLocalFile(content, name, type, userId)
    return NextResponse.json({ ...await getTeachingFileUrl(uploaded.fileId), name: uploaded.name, type: uploaded.type, ...(receiptPurpose && receiptPurpose !== 'map-avatar' ? { receipt: createScoreUploadReceipt({ fileId: uploaded.fileId, ownerId: userId, fileType: type, purpose: receiptPurpose }) } : {}) })
  }
  const fileId = await uploadCozeFile(content, name, type, userId)
  try {
    const access = await getCozeFileUrl(fileId)
    return NextResponse.json({ ...access, name, type, receipt: createScoreUploadReceipt({ fileId, ownerId: userId, fileType: type, purpose: receiptPurpose }) })
  } catch (error) {
    await deleteCozeFile(fileId).catch(() => {})
    throw error
  }
}

// 拼接与上传可能要几十秒（几百 MB 录音），放在后台跑，客户端用 /api/upload/status 轮询结果，
// 否则最后一片请求会顶到网关的响应超时。
function finalizeChunkedUpload(ownerId: string, uploadId: string, name: string, type: string) {
  setFinalizeState(ownerId, uploadId, { state: 'running' })
  void (async () => {
    try {
      const { stream } = await openUploadParts(ownerId, uploadId)
      if (cozeFilesEnabled()) {
        setFinalizeState(ownerId, uploadId, { state: 'done', fileId: await uploadCozeFileStream(stream, name, type, ownerId) })
        return
      }
      const pieces: Buffer[] = []
      for await (const piece of stream) pieces.push(piece as Buffer)
      const uploaded = await saveLocalFile(Buffer.concat(pieces), name, type, ownerId)
      setFinalizeState(ownerId, uploadId, { state: 'done', fileId: uploaded.fileId })
    } catch (error) {
      setFinalizeState(ownerId, uploadId, { state: 'failed', error: error instanceof ApiError ? error.message : '录音上传未完成，请重试保存' })
    } finally {
      await dropUploadSession(ownerId, uploadId).catch(() => {})
    }
  })()
}

export async function POST(request: Request) {
  return apiRoute(async () => {
    const form = await request.formData()
    const { user } = await actor(request, { user_id: form.get('user_id') })
    const requestedPurpose = form.get('purpose')
    const purpose = requestedPurpose === 'map-avatar' || requestedPurpose === 'score-cover' || requestedPurpose === 'score-page' ? requestedPurpose : undefined
    if (purpose === 'map-avatar') teacher(user)
    const file = form.get('file')
    if (!(file instanceof File) || !file.size) throw new ApiError('请选择非空的琴谱、录音或视频文件')
    if (purpose === 'score-cover' && file.size > 10 * 1024 * 1024) throw new ApiError('单个封面文件不能超过 10MB', 413)
    if (file.size > MAX_FILE_SIZE) throw new ApiError('单个文件不能超过 100MB', 413)
    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    const reportedType = file.type.split(';')[0].trim().toLowerCase()
    const type = extension === 'pdf' && (!reportedType || reportedType === 'application/octet-stream') ? 'application/pdf' : reportedType || EXTENSION_TYPES[extension] || ''
    if (!type.startsWith('image/') && type !== 'application/pdf' && !type.startsWith('audio/') && !type.startsWith('video/')) throw new ApiError('仅支持图片、PDF、音频和视频文件', 415)
    const name = file.name.replace(/[\\/]/g, '_')
    const chunkTotal = Number(form.get('chunk_total') ?? '')
    if (Number.isInteger(chunkTotal) && chunkTotal > 1) {
      const uploadId = String(form.get('upload_id') ?? '')
      const chunkIndex = Number(form.get('chunk_index') ?? '')
      if (!type.startsWith('audio/')) throw new ApiError('仅录音支持分片上传', 415)
      if (!UPLOAD_ID_PATTERN.test(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= chunkTotal || chunkTotal > UPLOAD_CHUNK_MAX_COUNT) throw new ApiError('录音分片参数无效')
      const chunk = await receiveUploadChunk({ ownerId: user.id, uploadId, index: chunkIndex, total: chunkTotal, content: Buffer.from(await file.arrayBuffer()) })
      if (!chunk.complete) return NextResponse.json({ pending: true, received: chunk.received, total: chunkTotal })
      finalizeChunkedUpload(user.id, uploadId, name, type)
      return NextResponse.json({ pending: true, finalizing: true, received: chunk.received, total: chunkTotal })
    }
    const content = Buffer.from(await file.arrayBuffer())
if ((purpose === 'map-avatar' || purpose === 'score-cover') && rasterImageType(content) !== type) throw new ApiError(`${purpose === 'score-cover' ? '封面' : '头像'}文件内容与图片类型不匹配，请上传 PNG、JPEG、WebP、GIF 或 AVIF 图片`, 415)
    const personalPdf = user.role === 'student' && type === 'application/pdf'
    if (personalPdf) {
      const { PDFDocument } = await import('pdf-lib')
      let pageCount: number
      try {
        const document = await PDFDocument.load(content, { updateMetadata: false })
        pageCount = document.getPageCount()
      } catch {
        throw new ApiError('无法读取 PDF，请上传完整且未加密的琴谱文件', 415)
      }
      if (pageCount < 1 || pageCount > MAX_SCORE_PAGES) throw new ApiError(`每份个人琴谱须包含 1 至 ${MAX_SCORE_PAGES} 页，请选择需要的页码后保存`)
    }
    return persistUpload(content, name, type, user.id, personalPdf ? 'score-pdf' : purpose)
  })
}

export async function GET(request: Request) {
  return apiRoute(async () => {
    const fileId = new URL(request.url).searchParams.get('file_id')?.trim()
    if (!fileId || fileId.length > 5000) throw new ApiError('缺少有效的文件编号')
    const { user, supabase } = await actor(request)
    if (!await canAccessTeachingFile(supabase, user, fileId)) throw new ApiError('文件不存在或无权访问', 404)
    return NextResponse.json(await getTeachingFileUrl(fileId))
  })
}

export async function DELETE(request: Request) {
  return apiRoute(async () => {
    const body = await readJson(request)
    const { user, supabase } = await actor(request, body)
    const fileId = typeof body.file_id === 'string' ? body.file_id.trim() : ''
    const receipt = typeof body.receipt === 'string' ? body.receipt : null
    const verified = verifyScoreUploadReceipt(receipt, { fileId, ownerId: user.id, purpose: 'score-cover' }) || verifyScoreUploadReceipt(receipt, { fileId, ownerId: user.id, purpose: 'score-page' })
    if (!fileId || fileId.length > 5000 || !verified) throw new ApiError('仅可清理本人尚未保存的琴谱文件上传', 403)
    const linked = await supabase.from('scores').select('id').eq('cover_file_id', fileId).limit(1)
    dbCheck(linked.error)
    if (linked.data?.length) throw new ApiError('封面已关联琴谱，不能作为未保存上传清理', 409)
    return NextResponse.json({ removed: await removeUnusedTeachingFile(supabase, fileId) })
  })
}
