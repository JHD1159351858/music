import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { ApiError } from './teaching-server'

// 部署网关对单次请求体硬限制 16MiB，长录音（45 分钟可达 40MB+）会被直接断开。
// 分片先落临时目录，拼齐后流式入对象存储，既不触碰网关限制，也不把整段录音读进内存。
export const UPLOAD_CHUNK_LIMIT = 8 * 1024 * 1024
export const UPLOAD_CHUNK_TOTAL_LIMIT = 512 * 1024 * 1024
export const UPLOAD_CHUNK_MAX_COUNT = 64
const sessionLifetime = 60 * 60 * 1000
const finalizeLifetime = 30 * 60 * 1000

function chunksRoot(): string {
  return path.join(tmpdir(), 'zhiyin-upload-chunks')
}

function sessionId(ownerId: string, uploadId: string): string {
  return createHash('sha256').update(`${ownerId}:${uploadId}`).digest('hex').slice(0, 32)
}

function sessionPath(ownerId: string, uploadId: string): string {
  return path.join(chunksRoot(), sessionId(ownerId, uploadId))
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

export async function receiveUploadChunk(chunk: UploadChunk): Promise<{ received: number; complete: boolean }> {
  if (chunk.content.length > UPLOAD_CHUNK_LIMIT) throw new ApiError('单个上传分片不能超过 8MB', 413)
  if (chunk.total > UPLOAD_CHUNK_MAX_COUNT) throw new ApiError('录音分片数量超出上限，请缩短单次录音时长', 413)
  const directory = sessionPath(chunk.ownerId, chunk.uploadId)
  await mkdir(directory, { recursive: true })
  await writeFile(path.join(directory, `${String(chunk.index).padStart(3, '0')}.part`), chunk.content)
  await pruneStaleSessions()
  const parts = (await readdir(directory)).filter(name => name.endsWith('.part')).sort()
  return { received: parts.length, complete: parts.length >= chunk.total }
}

export async function openUploadParts(ownerId: string, uploadId: string): Promise<{ stream: Readable; size: number }> {
  const directory = sessionPath(ownerId, uploadId)
  const parts = (await readdir(directory)).filter(name => name.endsWith('.part')).sort()
  const files = parts.map(name => path.join(directory, name))
  let size = 0
  for (const file of files) size += (await stat(file)).size
  if (!size) throw new ApiError('录音分片已失效，请重新保存录音', 410)
  if (size > UPLOAD_CHUNK_TOTAL_LIMIT) {
    await dropUploadSession(ownerId, uploadId)
    throw new ApiError('录音文件过大，请缩短单次录音时长', 413)
  }
  async function* readSequentially(): AsyncGenerator<Buffer> {
    for (const file of files) {
      for await (const piece of createReadStream(file)) yield piece as Buffer
    }
  }
  return { stream: Readable.from(readSequentially()), size }
}

export async function dropUploadSession(ownerId: string, uploadId: string): Promise<void> {
  await rm(sessionPath(ownerId, uploadId), { recursive: true, force: true })
}

export type FinalizeState =
  | { state: 'running' }
  | { state: 'done'; fileId: string }
  | { state: 'failed'; error: string }

interface FinalizeEntry { state: FinalizeState; updatedAt: number }

const finalizeStates = new Map<string, FinalizeEntry>()

function pruneFinalizeStates(): void {
  const deadline = Date.now() - finalizeLifetime
  for (const [key, entry] of finalizeStates) {
    if (entry.updatedAt < deadline) finalizeStates.delete(key)
  }
}

export function setFinalizeState(ownerId: string, uploadId: string, state: FinalizeState): void {
  pruneFinalizeStates()
  finalizeStates.set(sessionId(ownerId, uploadId), { state, updatedAt: Date.now() })
}

export function readFinalizeState(ownerId: string, uploadId: string): FinalizeState | null {
  return finalizeStates.get(sessionId(ownerId, uploadId))?.state ?? null
}

export function clearFinalizeState(ownerId: string, uploadId: string): void {
  finalizeStates.delete(sessionId(ownerId, uploadId))
}
