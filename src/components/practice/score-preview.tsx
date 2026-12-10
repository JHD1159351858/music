'use client'

import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import type { Score } from '@/lib/teaching-types'
import { SCORE_PERIODS, SCORE_TYPES, scoreClassificationValue } from '@/lib/score-classification'
import { getScorePages } from '@/lib/score-pages'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { inkEndpoint, type ScoreTool } from '@/lib/score-strokes'
import { InkTools } from '@/components/practice/score-ink'
import { ScorePageNavigation } from '@/components/practice/score-page-navigation'
import { ScoreViewport } from '@/components/practice/score-viewport'
import { usePersonalPdfPages } from '@/components/practice/use-personal-pdf-pages'
import { ScoreDownloadButton } from '@/components/practice/score-download-button'
import { INITIAL_SCORE_VIEW, MAX_SCORE_ZOOM, MIN_SCORE_ZOOM, zoomScoreAt } from '@/components/practice/score-viewport-math'

export function ScorePreview({ score, onClose }: { score: Score; onClose: () => void }) {
  const [view, setView] = useState(INITIAL_SCORE_VIEW)
  const [tool, setTool] = useState<ScoreTool>('read')
  const [pageIndex, setPageIndex] = useState(0)
  const [fullscreen, setFullscreen] = useState(false)
  const container = useRef<HTMLDivElement>(null)
  const pages = getScorePages(score)
  const page = pages[pageIndex] ?? pages[0]
  const pdf = page?.file_type === 'application/pdf' || /\.pdf(?:\?|$)/i.test(page?.file_name ?? page?.image_url ?? '')
  const [pdfAttempt, setPdfAttempt] = useState(0)
  const personalPdf = usePersonalPdfPages(score, pageIndex, 1, pdfAttempt)
  const previewImage = personalPdf.active ? personalPdf.images.get(pageIndex) : page?.image_url
  const count = personalPdf.active ? personalPdf.count : pages.length
  const visiblePage = (index: number) => {
    const source = pages[personalPdf.active ? 0 : index]
    const src = personalPdf.active ? personalPdf.images.get(index) : source?.image_url
    return index >= 0 && index < count && src ? [{ src, alt: `${score.title}第 ${index + 1} 页`, inkEndpoint: score.source === 'student' ? inkEndpoint(score.id, index, source) : undefined }] : []
  }
  const changePage = (index: number) => { setPageIndex(index); setView(INITIAL_SCORE_VIEW) }
  useEffect(() => {
    const changed = () => setFullscreen(document.fullscreenElement === container.current)
    document.addEventListener('fullscreenchange', changed)
    return () => { document.removeEventListener('fullscreenchange', changed) }
  }, [])
  async function toggleFullscreen() {
    if (fullscreen) {
      if (document.fullscreenElement === container.current) {
        await document.exitFullscreen().catch(() => toast.error('无法退出浏览器全屏。'))
      } else setFullscreen(false)
      return
    }
    if (container.current?.requestFullscreen) {
      try {
        await container.current.requestFullscreen()
        return
      } catch { /* Embedded pages and some browsers can use the page layout below. */ }
    }
    setFullscreen(true)
  }
  async function close() {
    if (document.fullscreenElement === container.current) await document.exitFullscreen().catch(() => {})
    onClose()
  }
  return <Dialog open onOpenChange={(open) => { if (!open) void close() }}>
    <DialogContent ref={container} className={`flex flex-col gap-3 overflow-hidden bg-background p-3 sm:max-w-6xl sm:p-4 xl:p-6 ${fullscreen ? 'inset-0 h-dvh max-w-none! translate-x-0 translate-y-0 rounded-none border-0' : page?.image_url ? 'h-[90dvh]' : 'max-h-[90dvh]'}`}>
      <DialogHeader className="shrink-0 pr-8"><DialogTitle>{score.title}</DialogTitle><DialogDescription className="max-h-[14dvh] overflow-y-auto">{score.composer} · {scoreClassificationValue(SCORE_TYPES, score.score_type) ?? '类型未设置'} · {scoreClassificationValue(SCORE_PERIODS, score.period) ?? '时期未设置'}{score.score_style ? ` · 风格 ${score.score_style}` : ''}{score.tips ? ` · ${score.tips}` : ''}</DialogDescription></DialogHeader>
      {page?.image_url ? <>
        <div className="flex shrink-0 flex-wrap items-center gap-2 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
          {personalPdf.failed && <Button variant="outline" size="sm" onClick={() => setPdfAttempt(attempt => attempt + 1)}>重试横向读谱</Button>}
          {score.source === 'student' && (!pdf || personalPdf.active) && <InkTools tool={tool} onChange={setTool} />}
          <Button variant="outline" size="icon" aria-label="缩小谱面" disabled={view.zoom <= MIN_SCORE_ZOOM} onClick={() => setView(value => zoomScoreAt(value, value.zoom - 0.25, { x: 0, y: 0 }))}><ZoomOut className="h-4 w-4" /></Button>
          <Button variant="ghost" size="sm" className="w-20 flex-col gap-0 text-xs" title="完整显示当前页并居中" onClick={() => setView(INITIAL_SCORE_VIEW)}>适应屏幕<span className="font-mono text-[10px]">{Math.round(view.zoom * 100)}%</span></Button>
          <Button variant="outline" size="icon" aria-label="放大谱面" disabled={view.zoom >= MAX_SCORE_ZOOM} onClick={() => setView(value => zoomScoreAt(value, value.zoom + 0.25, { x: 0, y: 0 }))}><ZoomIn className="h-4 w-4" /></Button>
          <Button variant="outline" size="sm" className="ml-auto gap-2" onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}{fullscreen ? '退出全屏' : '全屏看谱'}</Button>
        </div>
        <div aria-label="琴谱显示区域" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted/20">
          <ScorePageNavigation index={pageIndex} count={count} onChange={changePage} />
          {pdf && !personalPdf.active ? <iframe src={`${page.image_url.split('#')[0]}#page=${pageIndex + 1}&${view.zoom === 1 ? 'view=Fit&zoom=page-fit' : `zoom=${Math.round(view.zoom * 100)}`}`} title={`${score.title}完整 PDF 琴谱`} className="h-full w-full border-0" /> : previewImage ? <ScoreViewport key={`${score.id}-${pageIndex}`} tool={tool} spread={{ current: visiblePage(pageIndex), previous: visiblePage(pageIndex - 1), next: visiblePage(pageIndex + 1), onTurn: direction => changePage(pageIndex + direction) }} view={view} onChange={setView} /> : <div role="status" className="flex h-full items-center justify-center text-muted-foreground">正在读取谱页…</div>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <ScoreDownloadButton score={score} />
          {!pdf && <ScoreDownloadButton score={score} pageIndex={pageIndex} />}
          <a href={page.image_url} target="_blank" rel="noreferrer" className="text-sm text-primary underline underline-offset-4">在新窗口打开{pages.length > 1 ? '当前页琴谱' : '完整琴谱'}</a>
        </div>
      </> : <p className="py-16 text-center text-muted-foreground">此曲目尚无谱面文件，可通过编辑琴谱补充。</p>}
    </DialogContent>
  </Dialog>
}
