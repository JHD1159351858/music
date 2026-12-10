'use client'

import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Eraser, Hand, Highlighter, Pen } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { errorMessage, jsonBody, teachingApi } from '@/components/teaching/api'
import type { InkPoint, ScoreStroke, ScoreTool } from '@/lib/score-strokes'

// A page can be reopened while its last stroke is still in flight.
const pending = new Map<string, Set<Promise<unknown>>>()
function track(endpoint: string, mutation: Promise<unknown>) {
  const writes = pending.get(endpoint) ?? new Set()
  pending.set(endpoint, writes)
  writes.add(mutation)
  const settled = () => {
    writes.delete(mutation)
    if (!writes.size && pending.get(endpoint) === writes) pending.delete(endpoint)
  }
  void mutation.then(settled, settled)
  return mutation
}

export function InkTools({ tool, onChange }: { tool: ScoreTool; onChange: (tool: ScoreTool) => void }) {
  return <div role="group" aria-label="个人琴谱标注" className="flex items-center gap-1">
    {([{ key: 'read', name: '浏览', Icon: Hand }, { key: 'highlighter', name: '荧光笔', Icon: Highlighter }, { key: 'marker', name: '记号笔', Icon: Pen }, { key: 'erase', name: '橡皮擦（点选笔迹）', Icon: Eraser }] as const).map(({ key, name, Icon }) =>
      <Button key={key} type="button" variant={tool === key ? 'secondary' : 'ghost'} size="icon" aria-label={name} title={name} aria-pressed={tool === key} onClick={() => onChange(key)}><Icon className="size-4" /></Button>)}
  </div>
}

export function ScoreInk({ endpoint, tool, width, height }: { endpoint: string; tool: ScoreTool; width: number; height: number }) {
  const [strokes, setStrokes] = useState<ScoreStroke[]>([])
  const [draft, setDraft] = useState<ScoreStroke | null>(null)
  const drawing = useRef<{ stroke: ScoreStroke; pointer: number } | null>(null)
  const writes = useRef(new Map<string, Promise<unknown>>())
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    void Promise.allSettled([...(pending.get(endpoint) ?? [])]).then(() => teachingApi<ScoreStroke[]>(endpoint, { signal: controller.signal })).then(rows => {
      if (!controller.signal.aborted) { setStrokes(rows); setStatus('ready') }
    }).catch(() => { if (!controller.signal.aborted) setStatus('error') })
    return () => controller.abort()
  }, [endpoint, attempt])
  const point = (event: PointerEvent<SVGSVGElement>): InkPoint | null => {
    const matrix = event.currentTarget.getScreenCTM()
    if (!matrix || !width || !height) return null
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    return [Math.round(10000 * p.x / width), Math.round(10000 * p.y / height)]
  }
  function down(event: PointerEvent<SVGSVGElement>) {
    if (tool === 'read') return
    event.stopPropagation()
    if (status !== 'ready' || drawing.current || event.button !== 0) return
    const p = point(event)
    if (!p || p.some(v => v < 0 || v > 10000)) return
    if (tool === 'erase') {
      const id = event.target instanceof Element ? event.target.getAttribute('data-stroke') : null
      const removed = strokes.find(stroke => stroke.id === id)
      if (!removed) return
      setStrokes(list => list.filter(stroke => stroke.id !== removed.id))
      void track(endpoint, Promise.resolve(writes.current.get(removed.id)).then(() => teachingApi(endpoint, { method: 'DELETE', ...jsonBody({ id: removed.id }) }))).catch(error => {
        toast.error('擦除失败：' + errorMessage(error))
        setAttempt(n => n + 1)
      })
      return
    }
    const stroke: ScoreStroke = { id: crypto.randomUUID(), tool, points: [p] }
    drawing.current = { stroke, pointer: event.pointerId }
    setDraft(stroke)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const item = drawing.current
    if (item?.pointer !== event.pointerId) return
    const p = point(event)
    if (!p) return
    const next: InkPoint = [Math.max(0, Math.min(10000, p[0])), Math.max(0, Math.min(10000, p[1]))]
    const last = item.stroke.points.at(-1)!
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 6) return
    if (item.stroke.points.length >= 4096) item.stroke.points = item.stroke.points.filter((_, i) => i % 2 === 0)
    item.stroke.points.push(next)
    setDraft({ ...item.stroke })
  }
  function finish(event: PointerEvent<SVGSVGElement>, cancel = false) {
    const item = drawing.current
    if (item?.pointer !== event.pointerId) return
    drawing.current = null
    setDraft(null)
    if (cancel) return
    const stroke = item.stroke
    setStrokes(list => [...list, stroke])
    const saved = track(endpoint, teachingApi(endpoint, { method: 'POST', ...jsonBody(stroke) }))
    writes.current.set(stroke.id, saved)
    void saved.catch(error => {
      toast.error('笔迹未保存：' + errorMessage(error))
      setStrokes(list => list.filter(other => other.id !== stroke.id))
    }).finally(() => writes.current.delete(stroke.id))
  }
  if (status === 'error') return <Button size="sm" variant="outline" className="pointer-events-auto absolute top-1 left-1" onPointerDown={e => e.stopPropagation()} onClick={() => setAttempt(n => n + 1)}>重新读取笔迹</Button>
  if (status === 'loading') return tool === 'read' ? null : <span role="status" className="absolute left-2 top-2 rounded bg-background/90 px-2 py-1 text-xs">正在读取笔迹…</span>
  return <svg aria-label="本页个人笔迹" viewBox={`0 0 ${width} ${height}`} className={`absolute inset-0 size-full touch-none ${tool === 'read' ? 'pointer-events-none' : 'pointer-events-auto cursor-crosshair'}`}
    onDoubleClick={event => event.stopPropagation()} onPointerDown={down} onPointerMove={move} onPointerUp={event => finish(event)} onPointerCancel={event => finish(event, true)}>
    {(draft ? [...strokes, draft] : strokes).map(stroke => {
      const coords = stroke.points.map(([x, y]) => `${x * width / 10000},${y * height / 10000}`)
      const marker = stroke.tool === 'marker'
      const points = coords.length === 1 ? coords[0] + ' ' + coords[0] : coords.join(' ')
      return <g key={stroke.id} fill="none" strokeLinecap="round" strokeLinejoin="round">
        <polyline data-stroke={stroke.id} points={points} stroke={marker ? 'var(--score-ink-pen, #23539d)' : 'var(--score-ink-highlight, #ffc400)'} strokeOpacity={marker ? 0.95 : 0.4} strokeWidth={Math.min(width, height) * (marker ? 0.004 : 0.025)} />
        {tool === 'erase' && <polyline data-stroke={stroke.id} points={points} stroke="transparent" strokeWidth={18} vectorEffect="non-scaling-stroke" />}
      </g>
    })}
  </svg>
}
