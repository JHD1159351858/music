import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ApiError } from './teaching-server'

// 部署网关对单次请求体硬限制 16MiB，长录音（45 分钟可达 40MB+）会被直接断开。
// 分片先落临时目录，拼齐后再整体入对象存储，规避网关限制。
export const UPLOAD_CHUNK_LIMIT = 8 * 1024 * 1024
export const UPLOAD_CHUNK_TOTAL_LIMIT = 128 * 1024 * 1024
export const UPLOAD_CHUNK_MAX_COUNT = 64
const sessionLifetime = 60 * 60 * 1000

function chunksRoot(): string {
  return path.join(tmpdir(), 'zhiyin-upload-chunks')
}

function sessionPath(ownerId: string, uploadId: string): string {
  const id = createHash('sha256').update(`${ownerId}:${uploadId}`).digest('hex').slice(0, 32)
  return path.join(chunksRoot(), id)
}

async function pruneStaleSessions(): Promise<void> {
  let entries: string[]
  try { entries = await readdir(chunksRoot()) } catch { return }
  await Promise.all(entries.map(async (entry) => {
    const target = path.join(chunksRoot(), entry)
    try {
      const info = await stat(target)
      if (Date.now() - info.mtimeMs > sessionLifetime) await rm(target, { recursive: true, force: true })
    } catch { /* 并发清理时目录可能已消失 */ }
  }))
}

export interface UploadChunk {
  ownerId: string
  uploadId: string
  index: number
  total: number
  content: Buffer
}

export async function receiveUploadChunk(chunk: UploadChunk): Promise<{ received: number; content: Buffer | null }> {
  if (chunk.content.length > UPLOAD_CHUNK_LIMIT) throw new ApiError('单个上传分片不能超过 8MB', 413)
  if (chunk.total > UPLOAD_CHUNK_MAX_COUNT) throw new ApiError('录音分片数量超出上限，请缩短单次录音时长', 413)
  const directory = sessionPath(chunk.ownerId, chunk.uploadId)
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, `${String(chunk.index).padStart(3, '0')}.part`), chunk.content)
  await pruneStaleSessions()
  const parts = (await readdir(directory)).filter(name => name.endsWith('.part')).sort()
  if (parts.length < chunk.total) return { received: parts.length, content: null }
  const buffered = await Promise.all(parts.slice(0, chunk.total).map(name => readFile(path.join(directory, name))))
  await rm(directory, { recursive: true, force: true })
  const content = Buffer.concat(buffered)
  if (content.length > UPLOAD_CHUNK_TOTAL_LIMIT) throw new ApiError('录音文件过大，请缩短单次录音时长', 413)
  return { received: parts.length, content }
}
