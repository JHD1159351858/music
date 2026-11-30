import type { Score, ScorePage } from '@/lib/teaching-types'
import { getScorePages } from '@/lib/score-pages'
import { teachingApi } from '@/components/teaching/api'

export type ScoreDownloadOptions = { format: 'pdf' } | { format: 'page'; pageIndex: number }

function safeName(value: string): string {
  return value.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().slice(0, 180) || '琴谱'
}

async function scorePageBlob(page: ScorePage): Promise<Blob> {
  if (!page.image_url) throw new Error('该谱页暂无可下载文件')
  let response: Response
  try { response = await fetch(page.image_url, { credentials: 'same-origin', referrerPolicy: 'no-referrer' }) }
  catch { throw new Error('谱页暂时无法下载。外部来源可能不允许直接读取，可在预览中打开来源下载。') }
  if (!response.ok) throw new Error('谱页下载失败，请重新打开琴谱后重试')
  return response.blob()
}

async function pngBytes(blob: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const image = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('浏览器暂不能转换这张谱图')
    context.drawImage(image, 0, 0)
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('谱图转换失败')), 'image/png'))
    canvas.width = 0
    canvas.height = 0
    return new Uint8Array(await png.arrayBuffer())
  } finally { image.close() }
}

export async function prepareScoreDownload(scoreId: string, options: ScoreDownloadOptions): Promise<{ blob: Blob; name: string }> {
  // Renew file links and recheck publication, class scope and ownership at download time.
  const score = await teachingApi<Score>(`/api/scores/${encodeURIComponent(scoreId)}`)
  const pages = getScorePages(score)
  if (!pages.length) throw new Error('此曲目尚无可下载的谱面')
  const first = pages[0]
  const originalPdf = pages.length === 1 && (first.file_type === 'application/pdf' || /\.pdf(?:\?|$)/i.test(first.file_name ?? first.image_url ?? ''))
  if (options.format === 'page' || originalPdf) {
    const page = options.format === 'page' ? pages[options.pageIndex] : first
    if (!page) throw new Error('该谱页已发生变化，请重新打开琴谱')
    const extension = originalPdf ? 'pdf' : (page.file_type ?? '').split('/')[1]?.replace('jpeg', 'jpg') || 'png'
    return { blob: await scorePageBlob(page), name: safeName(page.file_name || `${score.title}-第${options.format === 'page' ? options.pageIndex + 1 : 1}页.${extension}`) }
  }

  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  for (const [index, page] of pages.entries()) {
    try {
      const blob = await scorePageBlob(page)
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const image = bytes[0] === 0xff && bytes[1] === 0xd8 ? await pdf.embedJpg(bytes)
        : bytes[0] === 0x89 && bytes[1] === 0x50 ? await pdf.embedPng(bytes) : await pdf.embedPng(await pngBytes(blob))
      const output = pdf.addPage([image.width, image.height])
      output.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
    } catch (error: unknown) {
      throw new Error(`第 ${index + 1} 页无法导出。${error instanceof Error ? error.message : '请重新打开琴谱后重试。'}`)
    }
  }
  return { blob: new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' }), name: safeName(`${score.title}（谱页合成）.pdf`) }
}

export async function downloadScore(scoreId: string, options: ScoreDownloadOptions): Promise<void> {
  const { blob, name } = await prepareScoreDownload(scoreId, options)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
