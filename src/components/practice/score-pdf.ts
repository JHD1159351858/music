import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { version } from 'pdfjs-dist/package.json'
import { MAX_SCORE_PAGES } from '@/lib/score-pages'
import { inspectScorePdfPage, type ScorePdfPageKind } from './score-pdf-selection'

const assets = `/score-pdf-assets/${version}`
const PREVIEW_EDGE = 500
type Progress = (done: number, total: number) => void

export interface ScorePdfPreviewPage {
  number: number
  thumbnail: string | null
  kind: ScorePdfPageKind
}

export async function loadScorePdfTask(source: { url: string } | { data: Uint8Array }, signal: AbortSignal): Promise<PDFDocumentLoadingTask> {
  signal.throwIfAborted()
  const { getDocument, GlobalWorkerOptions }: typeof import('pdfjs-dist') = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${assets}/legacy/build/pdf.min.mjs`)
    .catch(() => { throw new Error('PDF 阅读组件加载失败，请刷新页面后重试。') })
  signal.throwIfAborted()

  GlobalWorkerOptions.workerSrc = `${assets}/legacy/build/pdf.worker.min.mjs`
  return getDocument({
    ...source,
    cMapUrl: `${assets}/cmaps/`,
    cMapPacked: true,
    iccUrl: `${assets}/iccs/`,
    standardFontDataUrl: `${assets}/standard_fonts/`,
    wasmUrl: `${assets}/wasm/`,
    stopAtErrors: true,
  })
}

async function readPdf<T>(file: File, signal: AbortSignal, read: (pdf: PDFDocumentProxy) => T | Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const task = await loadScorePdfTask({ data: new Uint8Array(await file.arrayBuffer()) }, signal)
  let cleanup: Promise<void> | undefined
  const destroy = () => cleanup ??= task.destroy()
  let rejectLoad: (reason: unknown) => void = () => {}
  const interrupted = new Promise<never>((_, reject) => { rejectLoad = reject })
  const abort = () => { rejectLoad(signal.reason); void destroy().catch(() => {}) }
  signal.addEventListener('abort', abort, { once: true })
  try {
    signal.throwIfAborted()
    const pdf = await Promise.race([task.promise, interrupted])
    if (pdf.numPages < 1) throw new Error('这份 PDF 没有可导入的页面。')
    return await read(pdf)
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'PasswordException') throw new Error('这份 PDF 需要密码。请用可打开的未加密副本重新导入。')
    if (error instanceof Error && ['InvalidPDFException', 'FormatError', 'UnknownErrorException'].includes(error.name)) throw new Error('无法读取 PDF，文件可能已损坏。请重新导出或选择另一份 PDF。')
    throw error
  } finally {
    signal.removeEventListener('abort', abort)
    await destroy().catch(() => {})
  }
}

export async function readScorePdfPage<T>(pdf: PDFDocumentProxy, number: number, edge: number, signal: AbortSignal, read: (canvas: HTMLCanvasElement) => T | Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const page = await pdf.getPage(number)
  signal.throwIfAborted()
  const natural = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(4, edge / Math.max(natural.width, natural.height)) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(viewport.width))
  canvas.height = Math.max(1, Math.ceil(viewport.height))
  const render = page.render({ canvas, viewport })
  const cancel = () => render.cancel()
  signal.addEventListener('abort', cancel, { once: true })
  try {
    await render.promise
    signal.throwIfAborted()
    const result = await read(canvas)
    signal.throwIfAborted()
    return result
  } finally {
    signal.removeEventListener('abort', cancel)
    canvas.width = 0
    canvas.height = 0
    page.cleanup()
  }
}

export async function scanScorePdf(file: File, signal: AbortSignal, onProgress: Progress): Promise<ScorePdfPreviewPage[]> {
  return readPdf(file, signal, async pdf => {
    const pages: ScorePdfPreviewPage[] = []
    onProgress(0, pdf.numPages)
    for (let number = 1; number <= pdf.numPages; number++) {
      try {
        pages.push(await readScorePdfPage(pdf, number, PREVIEW_EDGE, signal, canvas => {
          const context = canvas.getContext('2d')
          const kind = context ? inspectScorePdfPage(context.getImageData(0, 0, canvas.width, canvas.height)) : 'uncertain'
          return { number, kind, thumbnail: canvas.toDataURL('image/jpeg', 0.8) }
        }))
      } catch (error: unknown) {
        if (signal.aborted) throw error
        pages.push({ number, kind: 'uncertain', thumbnail: null })
      }
      onProgress(number, pdf.numPages)
    }
    return pages
  })
}

export async function scorePdfPageCount(file: File, signal: AbortSignal): Promise<number> {
  return readPdf(file, signal, pdf => pdf.numPages)
}

// Renders every selected page as a standalone JPEG, so the whole PDF (any size) is saved page by page.
export async function extractScorePageImages(file: File, groups: readonly (readonly number[])[], totalPages: number, signal: AbortSignal, onProgress: Progress): Promise<File[][]> {
  signal.throwIfAborted()
  if (!groups.length || groups.some(group => !group.length || group.length > MAX_SCORE_PAGES)) {
    throw new Error(`每份琴谱须选择 1 至 ${MAX_SCORE_PAGES} 页。`)
  }
  if (groups.some(group => group.some(number => !Number.isInteger(number) || number < 1 || number > totalPages))) {
    throw new Error('选中的页码超出这份 PDF 的范围。')
  }
  const base = file.name.replace(/\.pdf$/i, '')
  return readPdf(file, signal, async pdf => {
    const result: File[][] = []
    onProgress(0, groups.length)
    for (const group of groups) {
      signal.throwIfAborted()
      const images: File[] = []
      for (const number of group) {
        signal.throwIfAborted()
        const jpeg = await readScorePdfPage(pdf, number, 2000, signal, canvas => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9)))
        if (!jpeg) continue
        images.push(new File([jpeg], `${base}-第${number}页.jpg`, { type: 'image/jpeg' }))
      }
      signal.throwIfAborted()
      if (!images.length) throw new Error('无法生成琴谱页图片，请重试。')
      result.push(images)
      onProgress(result.length, groups.length)
    }
    return result
  })
}

export function extractPdfCover(file: File, signal: AbortSignal): Promise<File> {
  return readPdf(file, signal, pdf => readScorePdfPage(pdf, 1, 1100, signal, async canvas => {
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('无法提取 PDF 封面')), 'image/jpeg', 0.87)
    })
    return new File([blob], file.name.replace(/\.pdf$/i, '') + '-封面.jpg', { type: blob.type })
  }))
}
