import { ApiError, pageReferenceFilter, type TeachingClient } from './teaching-server'
import { deleteCozeFile, getCozeFileUrl } from './coze-files'
import { deleteLocalFile, getLocalFileUrl, LocalFileError } from './local-files'
import { getScorePages, scorePageFileIds, type ScoreFiles } from './score-pages'

type ScoreFile = ScoreFiles
interface PracticeFile { audio_file_id?: string | null; audio_url?: string | null }
interface SubmissionFiles extends PracticeFile {
  video_file_id?: string | null
  video_url?: string | null
  practice_records?: PracticeFile | null
}

export async function removeUnusedTeachingFile(supabase: TeachingClient, fileId: string): Promise<boolean> {
  const probes = [
    { table: 'scores', column: 'file_id' },
    { table: 'scores', column: 'pages' },
    { table: 'scores', column: 'cover_file_id' },
    { table: 'practice_records', column: 'audio_file_id' },
    { table: 'submissions', column: 'audio_file_id' },
    { table: 'submissions', column: 'video_file_id' },
    { table: 'map_musicians', column: 'avatar_file_id' },
  ]
  const references = await Promise.all([
    supabase.from('scores').select('id').eq('file_id', fileId).limit(1),
    supabase.from('scores').select('id').filter('pages', 'cs', pageReferenceFilter(fileId)).limit(1),
    supabase.from('scores').select('id').eq('cover_file_id', fileId).limit(1),
    supabase.from('practice_records').select('id').eq('audio_file_id', fileId).limit(1),
    supabase.from('submissions').select('id').eq('audio_file_id', fileId).limit(1),
    supabase.from('submissions').select('id').eq('video_file_id', fileId).limit(1),
    supabase.from('map_musicians').select('id').eq('avatar_file_id', fileId).limit(1),
  ])
  references.forEach((reference, index) => {
    if (!reference.error) return
    const probe = probes[index]
    throw new ApiError(`附件引用检查失败（${probe.table}.${probe.column}）：${reference.error.message}`, 500)
  })
  if (references.some(reference => reference.data?.length)) return false
  if (fileId.startsWith('local:')) { await deleteLocalFile(fileId); return true }
  if (!fileId.startsWith('coze:')) return false
  await deleteCozeFile(fileId)
  return true
}

export async function getTeachingFileUrl(fileId: string): Promise<{ fileId: string; url: string; expiresAt: string }> {
  if (fileId.startsWith('local:')) {
    try { return await getLocalFileUrl(fileId) }
    catch (error: unknown) { throw new ApiError(error instanceof LocalFileError ? error.message : '本地文件链接续签失败', error instanceof LocalFileError ? error.status : 500) }
  }
  if (fileId.startsWith('coze:')) return getCozeFileUrl(fileId)
  throw new ApiError('这份旧附件还没有迁入扣子对象存储，请重新上传原文件', 410)
}

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>()
const signedUrlCacheLimit = 20000

async function signedUrls(fileIds: (string | null | undefined)[], allowMissing = false): Promise<Map<string, string>> {
  const ids = [...new Set(fileIds.filter((id): id is string => !!id))]
  const urls = new Map<string, string>()
  if (!ids.length) return urls
  const missing: string[] = []
  for (const id of ids) {
    // 只缓存对象存储的签名链接（有效期 7 天）；本地文件删除后必须立刻失效。
    const hit = id.startsWith('coze:') ? signedUrlCache.get(id) : undefined
    if (hit && hit.expiresAt - Date.now() > 5 * 60 * 1000) urls.set(id, hit.url)
    else missing.push(id)
  }
  let cursor = 0
  await Promise.all(Array.from({ length: Math.min(8, missing.length) }, async () => {
    while (cursor < missing.length) {
      const fileId = missing[cursor++]!
      try {
        const file = await getTeachingFileUrl(fileId)
        urls.set(fileId, file.url)
        if (fileId.startsWith('coze:')) {
          if (signedUrlCache.size >= signedUrlCacheLimit) signedUrlCache.clear()
          signedUrlCache.set(fileId, { url: file.url, expiresAt: Date.parse(file.expiresAt) })
        }
      } catch (error: unknown) {
        if (!allowMissing && !(error instanceof ApiError && error.status === 410)) throw error
        urls.set(fileId, '')
      }
    }
  }))
  return urls
}

export interface RefreshScoreOptions {
  /** 列表页只需要封面与首图；整谱预览、下载、练习页需要全部页面链接。 */
  pages?: 'all' | 'first'
}

export async function refreshScoreFiles<T extends ScoreFile>(rows: T[], options: RefreshScoreOptions = {}): Promise<T[]> {
  const firstPageOnly = options.pages === 'first'
  const urls = await signedUrls(rows.flatMap(row => firstPageOnly ? scorePageFileIds(row).slice(0, 1) : scorePageFileIds(row)))
  const covers = await signedUrls(rows.map(row => row.cover_file_id), true)
  if (!urls.size && !covers.size && !rows.some(row => Object.prototype.hasOwnProperty.call(row, 'cover_file_id'))) return rows
  return rows.map((row) => {
    const pages = getScorePages(row).map(page => ({ ...page, image_url: page.file_id ? urls.get(page.file_id) ?? null : page.image_url }))
    return { ...row, ...(row.file_id ? { image_url: urls.get(row.file_id)! } : {}), ...(row.pages?.length ? { pages } : {}), ...(Object.prototype.hasOwnProperty.call(row, 'cover_file_id') ? { cover_url: row.cover_file_id ? covers.get(row.cover_file_id) || null : null } : {}) }
  })
}

export async function refreshPracticeFiles<T extends PracticeFile>(rows: T[]): Promise<T[]> {
  const urls = await signedUrls(rows.map((row) => row.audio_file_id))
  if (!urls.size) return rows
  return rows.map((row) => row.audio_file_id ? { ...row, audio_url: urls.get(row.audio_file_id)! } : row)
}

export async function refreshSubmissionFiles<T extends SubmissionFiles>(rows: T[]): Promise<T[]> {
  const urls = await signedUrls(rows.flatMap((row) => [row.audio_file_id, row.video_file_id, row.practice_records?.audio_file_id]))
  if (!urls.size) return rows
  return rows.map((row) => ({
    ...row,
    audio_url: row.audio_file_id ? urls.get(row.audio_file_id)! : row.audio_url,
    video_url: row.video_file_id ? urls.get(row.video_file_id)! : row.video_url,
    practice_records: row.practice_records?.audio_file_id ? { ...row.practice_records, audio_url: urls.get(row.practice_records.audio_file_id)! } : row.practice_records,
  }))
}
