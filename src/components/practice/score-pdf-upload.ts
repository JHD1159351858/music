import type { UploadedScoreFile } from './score-upload'

export function uploadPersonalScorePdf(body: FormData, setStage: (stage: string) => void): Promise<UploadedScoreFile> {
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
      const data = request.response
      if (request.status >= 200 && request.status < 300 && data?.fileId && data?.receipt) resolve(data)
      else reject(new Error(data?.error || `PDF 上传失败（${request.status}），请重试。`))
    }
    request.open('POST', '/api/upload')
    request.responseType = 'json'
    setStage('正在上传琴谱 PDF · 0%')
    request.send(body)
    watchProgress()
  })
}
