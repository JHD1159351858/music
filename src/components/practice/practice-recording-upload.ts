// 部署网关对单次请求体硬限制 16MiB，45 分钟以上的录音会超限并表现为 "Failed to fetch"。
// 超过阈值的录音切成 8MiB 分片依次上传，服务端拼齐后流式入对象存储；最后的合并上传在后台执行，
// 客户端用 /api/upload/status 轮询结果，避免长请求顶到网关响应超时。
export const RECORDING_DIRECT_LIMIT = 12 * 1024 * 1024
export const RECORDING_CHUNK_SIZE = 8 * 1024 * 1024
export const RECORDING_MAX_BYTES = 512 * 1024 * 1024
export const RECORDING_LIMIT_LABEL = '512MB（约 8 小时）'

export interface UploadedRecording { url: string; fileId: string }

interface ChunkResponse { pending?: boolean; finalizing?: boolean; url?: string; fileId?: string; error?: string }
interface FinalizeResponse { state?: 'running' | 'done'; url?: string; fileId?: string; error?: string }

async function submit(body: FormData): Promise<ChunkResponse> {
  let response: Response
  try {
    response = await fetch('/api/upload', { method: 'POST', body })
  } catch {
    throw new Error('网络中断，录音没能上传完成，请检查网络后重试保存')
  }
  const data = await response.json().catch(() => ({})) as ChunkResponse
  if (!response.ok) throw new Error(data.error || (response.status === 413 ? '录音文件超过单次上传上限，请缩短单次录音时长' : '录音上传失败，请重试保存'))
  return data
}

// 非 https 环境（如内网 http 预览）没有 randomUUID，仍需一个合法 UUID 作为会话编号。
function uploadSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes)
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

const finalizePollInterval = 1500
const finalizeTimeout = 10 * 60 * 1000

async function waitForFinalize(uploadId: string, userId: string): Promise<UploadedRecording> {
  const deadline = Date.now() + finalizeTimeout
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, finalizePollInterval))
    let response: Response
    try {
      response = await fetch(`/api/upload/status?upload_id=${uploadId}&user_id=${encodeURIComponent(userId)}`, { cache: 'no-store' })
    } catch {
      continue
    }
    const data = await response.json().catch(() => ({})) as FinalizeResponse
    if (data.state === 'running') continue
    if (!response.ok || data.state !== 'done') throw new Error(data.error || '录音上传未完成，请重试保存')
    if (!data.url || !data.fileId) throw new Error('录音上传未完成，请重试保存')
    return { url: data.url, fileId: data.fileId }
  }
  throw new Error('录音合并上传超时，录音仍保留在当前页面，可重试保存')
}

export async function uploadPracticeRecording(
  blob: Blob,
  options: { userId: string; filename: string; onProgress?: (percent: number) => void }
): Promise<UploadedRecording> {
  const { userId, filename, onProgress } = options
  if (blob.size > RECORDING_MAX_BYTES) throw new Error(`单次录音上限 ${RECORDING_LIMIT_LABEL}，请分段练习后分别存档`)
  const type = blob.type || 'audio/webm'
  if (blob.size <= RECORDING_DIRECT_LIMIT) {
    const body = new FormData()
    body.append('file', new File([blob], filename, { type }))
    body.append('user_id', userId)
    const data = await submit(body)
    if (!data.url || !data.fileId) throw new Error('录音上传未完成，请重试保存')
    onProgress?.(100)
    return { url: data.url, fileId: data.fileId }
  }
  const total = Math.ceil(blob.size / RECORDING_CHUNK_SIZE)
  const uploadId = uploadSessionId()
  for (let index = 0; index < total; index += 1) {
    const slice = blob.slice(index * RECORDING_CHUNK_SIZE, (index + 1) * RECORDING_CHUNK_SIZE)
    const body = new FormData()
    body.append('file', new File([slice], filename, { type }))
    body.append('user_id', userId)
    body.append('upload_id', uploadId)
    body.append('chunk_index', String(index))
    body.append('chunk_total', String(total))
    const data = await submit(body)
    onProgress?.(Math.round(((index + 1) / total) * 100))
    if (data.finalizing) return waitForFinalize(uploadId, userId)
    if (!data.pending && data.url && data.fileId) return { url: data.url, fileId: data.fileId }
  }
  throw new Error('录音上传未完成，请重试保存')
}
