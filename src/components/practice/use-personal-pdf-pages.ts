'use client'

import { useEffect, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { isPdfPage } from '@/lib/score-strokes'
import { getScorePages } from '@/lib/score-pages'
import type { Score } from '@/lib/teaching-types'
import { loadScorePdfTask, readScorePdfPage } from './score-pdf'
import { getScoreSpread, type ScoreSpreadSize } from './score-viewport-math'

// Keep only the current spread and its two neighbours for drag-to-turn.
export function usePersonalPdfPages(score: Score | null, index: number, size: ScoreSpreadSize, attempt = 0) {
  const pages = score ? getScorePages(score) : []
  const url = pages.length === 1 && isPdfPage(pages[0]) ? pages[0].image_url : null
  const [loaded, setLoaded] = useState<{ url: string; pdf: PDFDocumentProxy; cache: Map<number, string> } | null>(null)
  const [images, setImages] = useState<ReadonlyMap<number, string>>(new Map())
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setLoaded(null)
    setImages(new Map())
    setFailed(false)
    if (!url) return
    const controller = new AbortController()
    const cache = new Map<number, string>()
    let task: PDFDocumentLoadingTask | undefined
    async function open(source: string) {
      task = await loadScorePdfTask({ url: source }, controller.signal)
      if (controller.signal.aborted) { await task.destroy(); return }
      const pdf = await task.promise
      if (!controller.signal.aborted) setLoaded({ url: source, pdf, cache })
    }
    void open(url).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => {
      controller.abort()
      if (task) void task.destroy().catch(() => {})
      cache.forEach(src => URL.revokeObjectURL(src))
    }
  }, [url, attempt])

  const count = loaded?.url === url ? loaded?.pdf.numPages ?? 0 : 0
  const { start, end } = getScoreSpread(index, count, size)
  useEffect(() => {
    if (!loaded || loaded.url !== url || failed) return
    const { cache, pdf } = loaded
    const controller = new AbortController()
    const from = Math.max(0, start - size)
    const to = Math.min(pdf.numPages, end + size)
    for (const [i, src] of cache) {
      if (i < from || i >= to) { URL.revokeObjectURL(src); cache.delete(i) }
    }
    async function renderRange(low: number, high: number) {
      for (let i = low; i < high; i++) {
        if (cache.has(i)) continue
        const blob = await readScorePdfPage(pdf, i + 1, 2600, controller.signal, canvas =>
          new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('谱页无法显示')), 'image/png')))
        controller.signal.throwIfAborted()
        cache.set(i, URL.createObjectURL(blob))
        setImages(new Map(cache))
      }
    }
    async function render() {
      await renderRange(start, end)
      await renderRange(end, to)
      await renderRange(from, start)
    }
    void render().catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [loaded, url, failed, start, end, size])
  return { active: Boolean(url) && !failed, failed: Boolean(url) && failed, count, images }
}
