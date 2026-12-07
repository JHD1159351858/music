export interface UploadedScoreFile { fileId: string; url: string; name: string; type: string; receipt?: string }
export interface ScoreUploadPage { id: string; file: File | null; uploaded: UploadedScoreFile | null }

export async function uploadScorePages(
  pages: readonly ScoreUploadPage[],
  upload: (file: File, pageNumber: number) => Promise<UploadedScoreFile>,
  onUploaded: (id: string, uploaded: UploadedScoreFile) => void,
): Promise<UploadedScoreFile[]> {
  const files: UploadedScoreFile[] = []
  const pending = pages.entries()
  let stopped = false
  async function worker() {
    try {
      while (!stopped) {
        const item = pending.next()
        if (item.done) return
        const [index, page] = item.value
        if (page.uploaded) {
          files[index] = page.uploaded
          continue
        }
        if (!page.file) throw new Error('请选择琴谱文件')
        const uploaded = await upload(page.file, index + 1)
        files[index] = uploaded
        onUploaded(page.id, uploaded)
      }
    } catch (error) {
      stopped = true
      throw error
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(3, pages.length) }, worker))
  for (const result of results) if (result.status === 'rejected') throw result.reason
  return files
}
