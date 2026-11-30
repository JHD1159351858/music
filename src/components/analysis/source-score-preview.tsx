'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { AnalysisResult } from '@/lib/score-analysis'
import type { StoredScoreSource } from '@/lib/analysis-source'
import type { OpenSheetMusicDisplay } from 'opensheetmusicdisplay'

export function SourceScorePreview({ result, onChooseSource }: { result: AnalysisResult; onChooseSource: () => void }) {
  const container = useRef<HTMLDivElement>(null)
  const [source, setSource] = useState<StoredScoreSource | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(Boolean(result.scoreSource))

  useEffect(() => {
    if (!result.scoreSource || !result.historyId) return
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch(`/api/analysis/history/${encodeURIComponent(result.historyId!)}/source`, { cache: 'no-store', signal: controller.signal })
        if (!response.ok) throw new Error('暂时无法读取原谱，请重新打开分析记录')
        const data = await response.json() as StoredScoreSource
        if (!controller.signal.aborted) setSource(data)
      } catch (cause: unknown) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : '原谱读取失败')
          setLoading(false)
        }
      }
    }
    void load()
    return () => controller.abort()
  }, [result.historyId, result.scoreSource])

  useEffect(() => {
    const target = container.current
    if (!source || source.format === 'image' || !target) return
    let cancelled = false
    let display: OpenSheetMusicDisplay | null = null
    const render = async () => {
      try {
        const color = getComputedStyle(target).color
        if (source.format === 'abc') {
          const library = await import('abcjs')
          const { renderAbc } = ('default' in library ? library.default : library) as typeof import('abcjs')
          if (cancelled) return
          const tunes = renderAbc(target, source.content, { responsive: 'resize', foregroundColor: color, add_classes: true, staffwidth: 600 })
          if (!tunes.length || !target.querySelector('svg')) throw new Error('这份 ABC 暂时无法排版，可重新选择原稿')
        } else {
          const library = await import('opensheetmusicdisplay')
          const { OpenSheetMusicDisplay } = ('default' in library ? library.default : library) as typeof import('opensheetmusicdisplay')
          if (cancelled) return
          display = new OpenSheetMusicDisplay(target, {
            backend: 'svg', autoResize: true, drawTitle: true, defaultColorMusic: color, pageBackgroundColor: 'transparent',
          })
          const content = source.encoding === 'base64'
            ? new Blob([Uint8Array.from(atob(source.content), character => character.charCodeAt(0))])
            : new Blob([source.content], { type: 'application/xml' })
          await display.load(content)
          if (cancelled) return
          display.render()
        }
      } catch {
        if (!cancelled) setError('原谱已保存，但此文件暂无法排版显示，请重新导出后上传')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void render()
    return () => { cancelled = true; display?.dispose(); target.replaceChildren() }
  }, [source])

  return (
    <section aria-label="本次乐谱" className="min-w-0 rounded-xl border border-border bg-card p-4">
      <h2 className="font-serif text-lg font-semibold text-foreground">本次乐谱</h2>
      <p className="mt-1 break-all text-xs text-muted-foreground">{result.scoreSource?.name ?? result.fileName ?? result.title ?? '乐谱原稿'}</p>
      {!result.scoreSource ? <div className="py-12 text-center">
        <p className="mb-3 text-sm text-muted-foreground">这条旧记录未保存原稿，请重新选择并分析。</p>
        <Button variant="outline" size="sm" onClick={onChooseSource}>重新选择原谱</Button>
      </div> : <>
        {loading && <p role="status" className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />正在显示原谱…</p>}
        {error && <p role="alert" className="py-8 text-sm text-muted-foreground">{error}</p>}
        <div className="mt-4 max-h-[72dvh] overflow-auto" aria-label="原谱预览">
          {source?.format === 'image' ?
            // eslint-disable-next-line @next/next/no-img-element
            <img src={source.content} alt="本次上传的乐谱原图" className="h-auto w-full" onLoad={() => setLoading(false)} onError={() => { setLoading(false); setError('原图暂时无法显示') }} />
            : <div ref={container} className="min-w-0 text-foreground [&_svg]:max-w-full" />}
        </div>
      </>}
    </section>
  )
}
