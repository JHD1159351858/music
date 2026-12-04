import { createHash } from 'node:crypto'

export const cozeFileIdPattern = /^coze:zhiyin-([a-f0-9]{32})-[a-f0-9]{32}_[a-f0-9]{8}(?:\.[a-z0-9]{1,10})?$/

export function cozeOwnerHash(ownerId: string): string {
  return createHash('sha256').update(ownerId).digest('hex').slice(0, 32)
}

export function belongsToCozeFileOwner(fileId: string, ownerId: string): boolean {
  return cozeFileIdPattern.exec(fileId)?.[1] === cozeOwnerHash(ownerId)
}
