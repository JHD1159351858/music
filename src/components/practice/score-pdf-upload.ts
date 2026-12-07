import type { UploadedScoreFile } from './score-upload'

// 线上部署网关对单次请求体的硬限制（实测 16MiB，multipart 仍需少量余量）。
export const DEPLOYMENT_UPLOAD_LIMIT = 16 * 1024 * 1024 - 2 * 1024
export const UPLOAD_LIMIT_LABEL = '16MB'

export function uploadPersonalScorePdf(body: FormData, setStage: (stage: string) => void): Promise<UploadedScoreFile> {
  const file = body.get('file') as File | null
  if (file && file.size > DEPLOYMENT_UPLOAD_LIMIT) {
    return Promise.reject(new Error(`PDF 文件过大（${Math.round(file.size / 1024 / 1024)}MB），线上环境单文件限制约 16MB，请压缩或减小扫描分辨率后重试。`))
  }
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest()
    let uploaded = 0
    let idleTimer: ReturnType<typeof setTimeout>
    function watchProgress() {
      clearTimeout(idleTimer)
      idleTimer = setTimeout(() => request.abort(), 120_000)
    }

    request.upload.onprogress = event => {
      if (event.loaded <= uploaded) return
      uploaded = event.loaded
      watchProgress()
      if (event.lengthComputable && event.total > 0) {
        setStage(event.loaded >= event.total ? '上传完成，正在确认文件…' : `正在上传琴谱 PDF · ${Math.floor(100 * event.loaded / event.total)}%`)
      }
    }
    request.upload.onload = () => {
      watchProgress()
      setStage('上传完成，正在确认文件…')
    }
    request.onerror = () => reject(new Error('PDF 上传中断，请检查网络后重试。'))
    request.onabort = () => reject(new Error('PDF 上传连续两分钟未收到进展，请重试。'))
    request.onloadend = () => clearTimeout(idleTimer)
    request.onload = () => {
      const data = request.response as ({ fileId?: string; receipt?: string; error?: string; error_code?: string; error_message?: string } & Partial<UploadedScoreFile>) | null
      if (request.status >= 200 && request.status < 300 && data?.fileId && data?.receipt) resolve(data as UploadedScoreFile)
      else if (request.status === 413) {
        const detail = data?.error_message || data?.error
        reject(new Error(detail ? `${detail}，请压缩或减小扫描分辨率后重试。` : `PDF 文件过大，线上环境单文件限制约 16MB，请压缩或减小扫描分辨率后重试。`))
      }
      else reject(new Error(data?.error || `PDF 上传失败（${request.status}），请重试。`))
    }
    request.open('POST', '/api/upload')
    request.responseType = 'json'
    setStage('正在上传琴谱 PDF · 0%')
    request.send(body)
    watchProgress()
  })
}
