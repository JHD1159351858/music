import { randomUUID } from 'node:crypto'
import type { Readable } from 'node:stream'
import { ConfigurationError, projectResourceValue, S3Storage, usesProjectRuntimeAuth } from 'coze-coding-dev-sdk'
import { ApiError } from './teaching-server'
import { cozeFileIdPattern, cozeOwnerHash } from './coze-file-id'

export { belongsToCozeFileOwner } from './coze-file-id'

const linkLifetime = 7 * 24 * 60 * 60

function objectKey(fileId: string): string {
  if (!cozeFileIdPattern.test(fileId)) throw new ApiError('无效的 Coze 文件编号', 400)
  return fileId.slice('coze:'.length)
}

async function withStorage<T>(action: string, request: (storage: S3Storage) => Promise<T>): Promise<T> {
  try {
    const storage = new S3Storage()
    if (!usesProjectRuntimeAuth() && (!projectResourceValue('COZE_BUCKET_ENDPOINT_URL')?.trim()
      || !projectResourceValue('COZE_BUCKET_NAME')?.trim() || !process.env.COZE_WORKLOAD_IDENTITY_API_KEY?.trim())) {
      throw new ConfigurationError('Coze storage environment is incomplete')
    }
    return await request(storage)
  } catch (error) {
    if (error instanceof ConfigurationError) {
      throw new ApiError('Coze 对象存储尚未就绪，请在当前扣子项目接入对象存储并重新部署', 503)
    }
    throw new ApiError(`Coze 文件${action}失败，请稍后重试`, 502)
  }
}

export async function uploadCozeFile(content: Buffer, name: string, type: string, ownerId: string): Promise<string> {
  // Keep the original display name in the API. Only the extension belongs in the bucket key.
  const extension = /\.[a-z0-9]{1,10}$/i.exec(name)?.[0].toLowerCase() ?? ''
  const fileName = `zhiyin-${cozeOwnerHash(ownerId)}-${randomUUID().replaceAll('-', '')}${extension}`
  const key = await withStorage('上传', storage => storage.uploadFile({ fileContent: content, fileName, contentType: type }))
  return `coze:${key}`
}

export async function uploadCozeFileStream(stream: Readable, name: string, type: string, ownerId: string): Promise<string> {
  const extension = /\.[a-z0-9]{1,10}$/i.exec(name)?.[0].toLowerCase() ?? ''
  const fileName = `zhiyin-${cozeOwnerHash(ownerId)}-${randomUUID().replaceAll('-', '')}${extension}`
  const key = await withStorage('上传', storage => storage.streamUploadFile({ stream, fileName, contentType: type }))
  return `coze:${key}`
}


export async function getCozeFileUrl(fileId: string): Promise<{ fileId: string; url: string; expiresAt: string }> {
  const key = objectKey(fileId)
  const expiresAt = new Date(Date.now() + linkLifetime * 1000).toISOString()
  return withStorage('链接生成', async storage => {
    const url = await storage.generatePresignedUrl({ key, expireTime: linkLifetime })
    if (!['https:', 'http:'].includes(new URL(url).protocol)) throw new Error('Invalid Coze download URL')
    return { fileId, url, expiresAt }
  })
}

export async function deleteCozeFile(fileId: string): Promise<void> {
  const fileKey = objectKey(fileId)
  await withStorage('删除', async storage => {
    if (!await storage.deleteFile({ fileKey })) throw new Error('Coze did not confirm deletion')
  })
}
