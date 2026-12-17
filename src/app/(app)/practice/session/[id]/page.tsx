'use client'

import { Suspense, useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, FileMusic, Loader2, Maximize, MicOff, Minimize, Pause, Play, RotateCcw, Sparkles, Square, X, ZoomIn, ZoomOut } from 'lucide-react'
import { toast } from 'sonner'
import { useUser } from '@/lib/user-context'
import type { Score } from '@/lib/teaching-types'
import { SCORE_PERIODS, SCORE_TYPES, scoreClassificationValue } from '@/lib/score-classification'
import { getScorePages } from '@/lib/score-pages'
import { Button } from '@/components/ui/button'
import { ChatPanel } from '@/components/chat-panel'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { savePracticeDraft, type PracticeSaveDraft } from '@/components/practice/practice-save'
import { RECORDING_LIMIT_LABEL, RECORDING_MAX_BYTES, uploadPracticeRecording } from '@/components/practice/practice-recording-upload'
import { withSeekableDuration } from '@/components/practice/recording-duration'
import { ScoreViewport, type ScoreViewportPage } from '@/components/practice/score-viewport'
import { usePersonalPdfPages } from '@/components/practice/use-personal-pdf-pages'
import { inkEndpoint, type ScoreTool } from '@/lib/score-strokes'
import { InkTools } from '@/components/practice/score-ink'
import { ScorePageNavigation } from '@/components/practice/score-page-navigation'
import { ScoreCover } from '@/components/practice/score-cover'
import { PracticeReady } from '@/components/practice/practice-ready'
import { getScoreSpread, INITIAL_SCORE_VIEW, MAX_SCORE_ZOOM, MIN_SCORE_ZOOM, zoomScoreAt, type ScoreSpreadSize, type ScoreView } from '@/components/practice/score-viewport-math'
import { advanceSpeechReminder, INITIAL_SPEECH_REMINDER, type PracticeSound } from '@/components/practice/practice-sound'
import { createPracticeSoundMonitor, type PracticeSoundMonitor } from '@/components/practice/practice-sound-monitor'

type MicStatus = 'idle' | 'preparing' | 'recording' | 'denied' | 'stopped'
const pad = (n: number) => String(n).padStart(2, '0')
function recordingSizeLabel(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)}KB` : `${(bytes / (1024 * 1024)).toFixed(1)}MB`
}

async function jsonResponse<T>(res: Response): Promise<T> {
  const data: unknown = await res.json()
  if (!res.ok) throw new Error(typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string' ? data.error : '请求失败，请重试')
  return data as T
}

export default function PracticeSessionPage() {
  return <Suspense fallback={<p className="py-12 text-center text-muted-foreground">正在准备练习…</p>}><PracticeSession /></Suspense>
}

function PracticeSession() {
  const { id } = useParams<{ id: string }>()
  const { user } = useUser()
  const router = useRouter()
  const params = useSearchParams()
  const taskId = params.get('task_id')
  const [score, setScore] = useState<Score | null>(null)
  const [loadError, setLoadError] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const [started, setStarted] = useState(false)
  const [scoreReady, setScoreReady] = useState(false)
  const [scoreImageError, setScoreImageError] = useState(false)
  const [scoreLoadAttempt, setScoreLoadAttempt] = useState(0)
  const [paused, setPaused] = useState(false)
  const [pauseCount, setPauseCount] = useState(0)
  const [mic, setMic] = useState<MicStatus>('idle')
  const [micError, setMicError] = useState('')
  const [saving, setSaving] = useState(false)
  const [ended, setEnded] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [uploadPercent, setUploadPercent] = useState<number | null>(null)
  const [recordedBytes, setRecordedBytes] = useState(0)
  const [scoreView, setScoreView] = useState(INITIAL_SCORE_VIEW)
  const [rightScoreView, setRightScoreView] = useState(INITIAL_SCORE_VIEW)
  const [tool, setTool] = useState<ScoreTool>('read')
  const [pageIndex, setPageIndex] = useState(0)
  const [spreadSize, setSpreadSize] = useState<ScoreSpreadSize>(1)
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px) and (pointer: fine)')
    const sync = () => setDesktop(media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])
  const [scoreFocused, setScoreFocused] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [leaveOpen, setLeaveOpen] = useState(false)
  const [sound, setSound] = useState<PracticeSound | 'loading' | 'unavailable'>('loading')
  const [speechReminder, setSpeechReminder] = useState(false)
  const startedRef = useRef(false)
  const soundMonitor = useRef<PracticeSoundMonitor | null>(null)
  const speechStreak = useRef(INITIAL_SPEECH_REMINDER)
  const requestingMic = useRef(false)
  const pendingAudioContext = useRef<AudioContext | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const recordedBytesRef = useRef(0)
  const finishRef = useRef<(() => Promise<void>) | null>(null)
  const micGenerationRef = useRef(0)
  const pausedRef = useRef(false)
  const endedRef = useRef(false)
  const savingRef = useRef(false)
  const clockRef = useRef({ startedAt: '', runningSince: 0, accumulatedMs: 0, recordId: '' })
  const saveDraftRef = useRef<PracticeSaveDraft>({ audioBlob: null, audioUrl: null, audioFileId: null, recordId: null })
  const cancelMicRequest = useCallback(() => { micGenerationRef.current += 1 }, [])
  const resetScoreViews = useCallback(() => {
    setScoreView(INITIAL_SCORE_VIEW)
    setRightScoreView(INITIAL_SCORE_VIEW)
  }, [])

  const pages = score ? getScorePages(score) : []
  const page = pages[pageIndex] ?? pages[0]
  const pdf = page?.file_type === 'application/pdf' || /\.pdf(?:\?|$)/i.test(page?.file_name ?? page?.image_url ?? '')
  const personalPdf = usePersonalPdfPages(score, pageIndex, desktop ? spreadSize : 1, scoreLoadAttempt)
  const nativePdf = pdf && !personalPdf.active
  const size = nativePdf || !desktop ? 1 : spreadSize
  const pageCount = personalPdf.active ? personalPdf.count : pages.length
  const displayIndex = nativePdf && pages.length === 1 ? 0 : pageIndex
  const { start, end, previous, next } = getScoreSpread(displayIndex, pageCount, size)
  const doubleView = end - start === 2 && (personalPdf.active || Boolean(pages[start]?.image_url && pages[start + 1]?.image_url))
  const ready = personalPdf.active ? end > start && personalPdf.images.has(start) && personalPdf.images.has(end - 1) : scoreReady

  useEffect(() => {
    if (!score || startedRef.current) return
    setScoreReady(false)
    setScoreImageError(false)
    const visible = getScorePages(score).slice(start, end).filter(item => item.image_url)
    if (!visible.length) { setScoreReady(true); return }
    if (visible.some(item => item.file_type === 'application/pdf' || /\.pdf(?:\?|$)/i.test(item.file_name ?? item.image_url ?? ''))) return
    let remaining = visible.length
    let failed = false
    const images = visible.map(item => {
      const image = new Image()
      image.onload = () => { if (--remaining === 0 && !failed) setScoreReady(true) }
      image.onerror = () => { failed = true; setScoreImageError(true) }
      image.src = item.image_url!
      return image
    })
    return () => images.forEach(image => { image.onload = null; image.onerror = null })
  }, [score, scoreLoadAttempt, start, end])

  useEffect(() => {
    if (!user) return
    const controller = new AbortController()
    fetch(`/api/scores/${id}?user_id=${user.id}`, { signal: controller.signal })
      .then((res) => jsonResponse<Score>(res))
      .then((loaded) => { setScore(loaded); setPageIndex(0); resetScoreViews() })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setLoadError(cause instanceof Error ? cause.message : '琴谱加载失败')
      })
    return () => controller.abort()
  }, [id, user, resetScoreViews])

  const startMic = useCallback(async () => {
    if (endedRef.current || requestingMic.current || recorderRef.current?.state === 'recording') return
    window.dispatchEvent(new Event('zhiyin:practice-start'))
    requestingMic.current = true
    const generation = ++micGenerationRef.current
    if (!chunksRef.current.length) { recordedBytesRef.current = 0; setRecordedBytes(0) }
    setMic('preparing')
    setMicError('')
    let context: AudioContext | null = null
    try {
      // Create/resume the audio context during the user's click, before permission resolves.
      if (typeof AudioContext !== 'undefined') {
        try { context = new AudioContext({ sampleRate: 16000 }); pendingAudioContext.current = context; void context.resume().catch(() => {}) }
        catch { context = null }
      }
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('当前浏览器不支持在线录音，请使用支持麦克风的浏览器。')
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
      if (generation !== micGenerationRef.current || endedRef.current) {
        stream.getTracks().forEach((track) => track.stop())
        void context?.close().catch(() => {})
        return
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = stream
      const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream)
      recorderRef.current = recorder
      recorder.ondataavailable = (event: BlobEvent) => {
        if (!event.data.size) return
        chunksRef.current.push(event.data)
        recordedBytesRef.current += event.data.size
        setRecordedBytes(recordedBytesRef.current)
        if (recordedBytesRef.current > RECORDING_MAX_BYTES && !endedRef.current && !savingRef.current) {
          toast.warning(`录音已达单次上限 ${RECORDING_LIMIT_LABEL}，正在自动结束并保存`)
          void finishRef.current?.()
        }
      }
      recorder.onerror = () => {
        soundMonitor.current?.close()
        setSound('unavailable')
        setMic('denied')
        setMicError('录音发生错误，可重新启用麦克风。')
      }
      recorder.start(1000)
      if (pausedRef.current) recorder.pause()
      setMic('recording')
      soundMonitor.current?.close()
      setSound(context ? 'loading' : 'unavailable')
      if (context) soundMonitor.current = createPracticeSoundMonitor(context, stream, {
        onReady: () => setSound('unknown'),
        onSound: (next, durationMs) => {
          if (endedRef.current || pausedRef.current) return
          setSound(next)
          const update = advanceSpeechReminder(speechStreak.current, next, durationMs)
          speechStreak.current = update.state
          if (next === 'piano' || next === 'mixed') setSpeechReminder(false)
          if (update.remind) setSpeechReminder(true)
        },
        onUnavailable: () => setSound('unavailable'),
      })
      soundMonitor.current?.setPaused(pausedRef.current)
      const track = stream.getAudioTracks()[0]
      track?.addEventListener('ended', () => {
        if (generation !== micGenerationRef.current || endedRef.current) return
        soundMonitor.current?.close()
        setSound('unavailable')
        setMic('denied')
        setMicError('麦克风已断开，可重新启用。')
      }, { once: true })
    } catch (cause: unknown) {
      void context?.close().catch(() => {})
      if (generation !== micGenerationRef.current) return
      soundMonitor.current?.close()
      streamRef.current?.getTracks().forEach(track => track.stop())
      setSound('unavailable')
      setMic('denied')
      setMicError(cause instanceof Error && cause.name !== 'NotAllowedError' ? cause.message : '未获得麦克风权限。允许访问后可重新启用，计时仍会保留。')
    } finally {
      pendingAudioContext.current = null
      requestingMic.current = false
    }
  }, [])

  const startPractice = () => {
    if (!ready || startedRef.current) return
    const now = Date.now()
    startedRef.current = true
    clockRef.current = { startedAt: new Date(now).toISOString(), runningSince: now, accumulatedMs: 0, recordId: crypto.randomUUID() }
    setStarted(true)
    if (user) {
      try { sessionStorage.setItem(`zhiyin-practiced:${user.id}`, new Date(now + 8 * 3600_000).toISOString().slice(0, 10)) }
      catch { /* Practice remains available when optional session storage is disabled. */ }
    }
    void startMic()
  }

  useEffect(() => {
    const interval = setInterval(() => {
      if (!startedRef.current || endedRef.current || pausedRef.current) return
      const clock = clockRef.current
      setElapsed(Math.floor((clock.accumulatedMs + Date.now() - clock.runningSince) / 1000))
    }, 250)
    return () => {
      clearInterval(interval)
      cancelMicRequest()
      soundMonitor.current?.close()
      void pendingAudioContext.current?.close().catch(() => {})
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [cancelMicRequest])

  useEffect(() => {
    if (!scoreFocused) return
    const exit = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setScoreFocused(false)
      if (!doubleView) resetScoreViews()
    }
    document.addEventListener('keydown', exit)
    return () => document.removeEventListener('keydown', exit)
  }, [scoreFocused, doubleView, resetScoreViews])

  const togglePause = () => {
    if (!startedRef.current || endedRef.current) return
    const next = !pausedRef.current
    const clock = clockRef.current
    if (next) {
      clock.accumulatedMs += Date.now() - clock.runningSince
      clock.runningSince = 0
      setPauseCount((count) => count + 1)
      setElapsed(Math.floor(clock.accumulatedMs / 1000))
    } else { clock.runningSince = Date.now() }
    pausedRef.current = next
    setPaused(next)
    soundMonitor.current?.setPaused(next)
    speechStreak.current = advanceSpeechReminder(speechStreak.current, 'paused', 0).state
    setSpeechReminder(false)
    const recorder = recorderRef.current
    if (next && recorder?.state === 'recording') recorder.pause()
    if (!next && recorder?.state === 'paused') recorder.resume()
  }

  const captureRecording = async () => {
    soundMonitor.current?.close()
    void pendingAudioContext.current?.close().catch(() => {})
    if (saveDraftRef.current.audioBlob) return
    const recorder = recorderRef.current
    ++micGenerationRef.current
    if (recorder && recorder.state !== 'inactive') {
      await new Promise<void>((resolve) => {
        recorder.addEventListener('stop', () => resolve(), { once: true })
        recorder.stop()
      })
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    const clock = clockRef.current
    const recordedMs = clock.accumulatedMs + (clock.runningSince ? Date.now() - clock.runningSince : 0)
    const raw = new Blob(chunksRef.current, { type: recorder?.mimeType || 'audio/webm' })
    const blob = await withSeekableDuration(raw, recordedMs)
    if (blob.size) saveDraftRef.current.audioBlob = blob
    setMic('stopped')
  }

  const finish = async () => {
    if (!user || !score || !startedRef.current || savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setSaveError('')
    setLeaveOpen(false)
    const clock = clockRef.current
    if (!endedRef.current) {
      if (!pausedRef.current) clock.accumulatedMs += Date.now() - clock.runningSince
      clock.runningSince = 0
      endedRef.current = true
      setEnded(true)
      setElapsed(Math.floor(clock.accumulatedMs / 1000))
    }
    try {
      await captureRecording()
      const recordId = await savePracticeDraft(saveDraftRef.current, async (blob) => {
        const extension = blob.type.includes('mp4') ? 'm4a' : 'webm'
        return uploadPracticeRecording(blob, { userId: user.id, filename: `practice_${clock.recordId}.${extension}`, onProgress: setUploadPercent })
      }, async (audio) => jsonResponse<{ id: string }>(await fetch('/api/practice', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: clock.recordId, user_id: user.id, task_id: taskId, score_id: score.id, piece_title: score.title, source: score.source,
          started_at: clock.startedAt, duration_seconds: Math.floor(clock.accumulatedMs / 1000), pause_count: pauseCount, ...audio }),
      })))
      toast.success(saveDraftRef.current.audioUrl ? '练习与录音已存档' : '练习记录已存档（本次未录音）')
      router.replace(taskId ? `/tasks/${encodeURIComponent(taskId)}?record_id=${encodeURIComponent(recordId)}` : '/practice?tab=history')
    } catch (cause: unknown) {
      setSaveError(cause instanceof Error ? cause.message : '保存失败，请重试')
      toast.error('存档未完成，录音保留在当前页面，可重试保存')
      savingRef.current = false
      setSaving(false)
      setUploadPercent(null)
    }
  }
  finishRef.current = finish

  const toggleScoreFocus = () => {
    setScoreFocused((focused) => !focused)
    if (!doubleView) resetScoreViews()
    setAssistantOpen(false)
  }

  const leave = async () => {
    endedRef.current = true
    ++micGenerationRef.current
    soundMonitor.current?.close()
    void pendingAudioContext.current?.close().catch(() => {})
    if (recorderRef.current?.state !== 'inactive') recorderRef.current?.stop()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    router.replace(taskId ? `/tasks/${encodeURIComponent(taskId)}` : '/practice')
  }

  const changePage = useCallback((index: number) => { setPageIndex(index); resetScoreViews() }, [resetScoreViews])
  const spreadPages = (from: number | null, to: number): ScoreViewportPage[] => {
    const visible: ScoreViewportPage[] = []
    for (let i = from ?? to; i < Math.min(to, pageCount); i++) {
      const src = personalPdf.active ? personalPdf.images.get(i) : pages[i]?.image_url
      const marks = score?.source === 'student' && score.owner_id === user?.id ? inkEndpoint(score.id, i, pages[personalPdf.active ? 0 : i]) : undefined
      if (src) visible.push({ src, inkEndpoint: marks, alt: `${score?.title}${pageCount > 1 ? `第 ${i + 1} 页` : ''}完整琴谱` })
    }
    return visible
  }
  const time = `${pad(Math.floor(elapsed / 3600))}:${pad(Math.floor((elapsed % 3600) / 60))}:${pad(elapsed % 60)}`
  const soundLabel = sound === 'piano' ? '检测到琴声' : sound === 'speech' ? '检测到人声' : sound === 'mixed' ? '琴声与人声' : sound === 'loading' ? '声音提醒准备中' : sound === 'unavailable' ? '声音提醒暂不可用' : '正在聆听'

  if (loadError) return <div className="space-y-4 py-16 text-center"><p role="alert" className="text-destructive">{loadError}</p><Button onClick={() => router.replace('/practice')}>返回琴谱库</Button></div>

  const zoomControls = (view: ScoreView, setView: Dispatch<SetStateAction<ScoreView>>, side?: '左页' | '右页') => <div role="group" aria-label={side ? `${side}缩放` : '谱面缩放'} className="flex shrink-0 items-center gap-1 rounded-lg border border-border px-1">
    {side && <span className="pl-1 text-xs text-muted-foreground">{side}</span>}
    <Button variant="ghost" size={side ? 'icon-sm' : 'icon'} aria-label={`缩小${side ?? ''}谱面`} onClick={() => setView(current => zoomScoreAt(current, current.zoom - 0.25, { x: 0, y: 0 }))} disabled={view.zoom <= MIN_SCORE_ZOOM}><ZoomOut className="h-4 w-4" /></Button>
    <button type="button" onClick={() => setView(INITIAL_SCORE_VIEW)} aria-label={side ? `${side}适应半屏` : undefined} className={`flex flex-col items-center px-1 py-1 text-xs text-muted-foreground ${side ? 'min-w-12' : 'min-w-20'}`} title={side ? `完整显示${side}并居中` : '完整显示曲谱并居中'}>
      <span>{side ? '适应' : '适应屏幕'}</span><span className="font-mono text-[10px] tabular-nums">{Math.round(view.zoom * 100)}%</span>
    </button>
    <Button variant="ghost" size={side ? 'icon-sm' : 'icon'} aria-label={`放大${side ?? ''}谱面`} onClick={() => setView(current => zoomScoreAt(current, current.zoom + 0.25, { x: 0, y: 0 }))} disabled={view.zoom >= MAX_SCORE_ZOOM}><ZoomIn className="h-4 w-4" /></Button>
  </div>
  const scoreZoomControls = doubleView ? <>{zoomControls(scoreView, setScoreView, '左页')}{zoomControls(rightScoreView, setRightScoreView, '右页')}</> : zoomControls(scoreView, setScoreView)
  const pageControls = <>
    {personalPdf.failed && <Button variant="outline" size="sm" onClick={() => setScoreLoadAttempt(attempt => attempt + 1)}>重试横向读谱</Button>}
    {score?.source === 'student' && score.owner_id === user?.id && !nativePdf && <InkTools tool={tool} onChange={setTool} />}
    {desktop && !nativePdf && pageCount > 1 && <div role="group" aria-label="琴谱显示模式" className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border p-0.5">
      {([1, 2] as const).map(mode => <Button key={mode} type="button" size="sm" variant={size === mode ? 'secondary' : 'ghost'} aria-pressed={size === mode} onClick={() => {
        if (mode !== size) { setSpreadSize(mode); resetScoreViews() }
      }}>{mode === 1 ? '单页' : '双页'}</Button>)}
    </div>}
  </>
  const scoreTools = 'flex min-w-0 flex-wrap items-center gap-2 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11'

  return (
    <div data-score-focused={scoreFocused ? '' : undefined} className={`fixed inset-0 z-50 flex h-dvh flex-col overflow-hidden bg-background text-foreground pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] ${user?.role === 'student' ? 'concert-practice' : ''}`}>
      <header className={`concert-practice-header ${scoreFocused ? 'hidden' : 'grid'} shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-b border-border bg-card px-4 py-2 md:px-6 min-[60rem]:landscape:grid-cols-[minmax(0,1fr)_auto_auto]`}>
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" disabled={saving} onClick={() => { if (startedRef.current) setLeaveOpen(true); else void leave() }} aria-label="返回琴谱库" className="pointer-coarse:size-11"><ArrowLeft className="h-5 w-5" /></Button>
          {score && user?.role === 'student' && <ScoreCover score={score} className="concert-practice-cover md:max-xl:landscape:h-10! md:max-xl:landscape:w-8! min-[60rem]:max-lg:landscape:hidden!" />}
          <div className="min-w-0"><h1 title={score?.title} className="truncate font-serif text-lg font-semibold">{score?.title ?? '正在准备琴谱…'}</h1><p className="truncate text-xs text-muted-foreground">{score?.composer}{score && ` · ${scoreClassificationValue(SCORE_TYPES, score.score_type) ?? '类型未设置'} · ${scoreClassificationValue(SCORE_PERIODS, score.period) ?? '时期未设置'}`}{score?.score_style ? ` · 风格 ${score.score_style}` : ''}{taskId ? ' · 任务练习' : ' · 沉浸练习'}</p></div>
        </div>
        <div role="toolbar" aria-label="琴谱控制" className={`${scoreTools} col-span-full col-start-1 row-start-2 min-[60rem]:landscape:col-span-1 min-[60rem]:landscape:col-start-2 min-[60rem]:landscape:row-start-1`}>
          {pageControls}{scoreZoomControls}
        </div>
        <div className="col-start-2 row-start-1 flex items-center gap-1 sm:gap-2 min-[60rem]:landscape:col-start-3 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
          <Button variant="outline" size="sm" aria-label="全屏看谱" title="全屏看谱" onClick={toggleScoreFocus}><Maximize className="h-4 w-4" /><span className="hidden sm:inline min-[60rem]:max-xl:landscape:hidden">全屏看谱</span></Button>
          <Button variant={assistantOpen ? 'secondary' : 'ghost'} size="sm" aria-label="AI 助教" aria-expanded={assistantOpen} title="AI 助教" onClick={() => setAssistantOpen((v) => !v)}><Sparkles className="h-4 w-4" /><span className="hidden sm:inline min-[60rem]:max-xl:landscape:hidden">AI 助教</span></Button>
        </div>
      </header>
      {!scoreFocused && score?.tips && <div className="max-h-[14dvh] shrink-0 overflow-y-auto border-b border-border bg-primary/5 px-5 py-2 text-xs leading-relaxed text-primary">教师提醒：{score.tips}</div>}
      {speechReminder && !paused && !ended && <div role="status" aria-label="练琴声音提醒" className="flex shrink-0 items-center justify-between gap-3 border-b border-primary/30 bg-card px-5 py-3 text-sm">
        <p>这段时间主要检测到人声，已经约 30 秒了。准备好后继续练琴吧。</p><Button variant="ghost" size="sm" onClick={() => setSpeechReminder(false)}>知道了</Button>
      </div>}
      <div className="relative flex min-h-0 flex-1">
        <section aria-label="琴谱显示区域" className="concert-score-stage flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-muted/20">
          {scoreFocused && <div role="toolbar" aria-label="全屏看谱控制" className={`${scoreTools} z-20 m-2 shrink-0 justify-end self-end rounded-lg bg-card/95 p-1 shadow-sm`}>{pageControls}{scoreZoomControls}<Button variant="outline" size="sm" onClick={toggleScoreFocus} className="gap-2" title="退出全屏看谱（Esc）"><Minimize className="h-4 w-4" />退出全屏</Button></div>}
          <div className="relative min-h-0 flex-1">
          <ScorePageNavigation index={displayIndex} count={pageCount} size={size} onChange={changePage} />
          {!score ? <div className="flex h-full items-center justify-center gap-3 text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" />正在加载琴谱…</div> : page?.image_url ? nativePdf ? <iframe key={`${score.id}-${pageIndex}-${scoreLoadAttempt}`} onLoad={() => setScoreReady(true)} onError={() => setScoreImageError(true)} src={`${page.image_url.split('#')[0]}#page=${pageIndex + 1}&${scoreView.zoom === 1 ? 'view=Fit&zoom=page-fit' : `zoom=${Math.round(scoreView.zoom * 100)}`}`} title={`${score.title}完整 PDF 琴谱`} className="h-full min-h-full w-full border-0" /> : personalPdf.active && !ready ? <div role="status" className="flex h-full items-center justify-center text-muted-foreground">正在读取谱页…</div> : <ScoreViewport key={`${score.id}-${start}-${size}`} tool={tool} spread={{
            current: spreadPages(start, end),
            previous: spreadPages(previous, start),
            next: spreadPages(next, end + size),
            onTurn: direction => {
              const destination = direction === 1 ? next : previous
              if (destination !== null) changePage(destination)
            },
          }} view={scoreView} onChange={setScoreView} rightPane={doubleView ? { view: rightScoreView, onChange: setRightScoreView } : undefined} /> : <div className="flex h-full min-h-72 flex-col items-center justify-center gap-4 p-8 text-center"><FileMusic className="h-14 w-14 text-primary/40" /><h2 className="font-serif text-2xl">{score.title}</h2><p className="max-w-md text-sm leading-relaxed text-muted-foreground">{page?.file_id ? '这页旧谱面还没有迁入扣子存储，请由上传者在曲库中重新上传原文件。' : '该曲目暂未上传谱面文件。可继续计时练习，或请教师补充琴谱。'}</p></div>}
          {score && !started && <div className="absolute inset-0 z-30 flex overflow-y-auto bg-background/75 p-3 sm:p-5">
            {ready ? <PracticeReady title={score.title} composer={score.composer} onStart={startPractice} /> :
              <div role="status" className="m-auto max-w-sm space-y-4 rounded-xl border border-primary/30 bg-card p-6 text-center shadow-lg">
                {scoreImageError ? <><p>谱面加载失败，请重新加载。</p><Button variant="outline" onClick={() => setScoreLoadAttempt(value => value + 1)}>重新加载谱面</Button></> : <><Loader2 className="mx-auto size-6 animate-spin text-primary" /><p>正在准备谱面…</p></>}
              </div>}          </div>}
          </div>
        </section>
        {assistantOpen && <aside aria-label="知音 AI 助教" className="absolute inset-y-0 right-0 z-10 flex w-80 max-w-full flex-col border-l border-border bg-background p-3 shadow-xl sm:w-96 xl:pointer-fine:landscape:static xl:pointer-fine:landscape:shrink-0"><div className="mb-2 flex items-center justify-between text-sm"><span className="text-primary">知音 · AI 助教</span><Button variant="ghost" size="icon" onClick={() => setAssistantOpen(false)} aria-label="关闭 AI 助教" className="pointer-coarse:size-11"><X className="h-4 w-4" /></Button></div><ChatPanel className="min-h-0 flex-1" context={{ kind: 'score', name: score?.title }} placeholder="询问指法、节奏与练习方法…" /></aside>}
      </div>
      {!scoreFocused && micError && !ended && <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border bg-card px-5 py-2"><p className="text-xs text-muted-foreground">{micError}</p><Button size="sm" variant="outline" onClick={() => void startMic()} className="shrink-0 gap-2"><RotateCcw className="h-3.5 w-3.5" />启用录音</Button></div>}
      {saveError && <div role="alert" className="shrink-0 border-t border-destructive/30 bg-destructive/5 px-5 py-3 text-sm text-destructive">存档未完成：{saveError}。练习已停止计时，录音仍保留在当前页面，请点击「重试保存」。</div>}
      <footer className={`concert-practice-footer ${scoreFocused ? 'hidden' : 'flex'} shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-4 py-3 md:px-6 md:max-xl:landscape:py-2! pointer-coarse:[&_button]:min-h-11`}>
        <div className="flex items-center gap-5"><div><p className="text-[10px] tracking-wider text-muted-foreground">有效练习时长</p><div role="timer" aria-label="有效练习时长" className="font-mono text-3xl font-semibold tabular-nums tracking-wide text-primary">{time}</div></div><div className="space-y-1"><p className="flex items-center gap-2 text-sm">{mic === 'recording' && !ended ? <><span className={`h-2 w-2 rounded-full ${paused ? 'bg-primary' : 'animate-pulse bg-destructive'}`} />{paused ? '录音暂停' : '正在录音'}</> : <><MicOff className="h-4 w-4 text-muted-foreground" />{ended ? '已结束' : mic === 'preparing' ? '准备录音…' : '未录音'}</>}</p><p className="text-[10px] text-muted-foreground">{!started ? '等待开始' : paused && !ended ? '计时已暂停' : `已暂停 ${pauseCount} 次`}</p>{started && !paused && !ended && mic === 'recording' && <p className="text-[10px] text-muted-foreground" aria-label="声音识别状态">{soundLabel}</p>}{started && !ended && mic === 'recording' && <p className="text-[10px] text-muted-foreground" aria-label="录音体积">{recordingSizeLabel(recordedBytes)} / 上限 {RECORDING_LIMIT_LABEL}</p>}</div></div>
        {started && <div className="flex items-center gap-2"><Button variant="outline" onClick={togglePause} disabled={ended || saving} className="gap-2">{paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}{paused ? '继续' : '暂停'}</Button><Button onClick={() => void finish()} disabled={saving} className="gap-2">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saveError ? <RotateCcw className="h-4 w-4" /> : <Square className="h-4 w-4" />}{saving ? uploadPercent === null ? '正在存档…' : uploadPercent >= 100 ? '正在合并录音…' : `正在上传录音 ${uploadPercent}%` : saveError ? '重试保存' : '结束并保存'}</Button></div>}
      </footer>
      <Dialog open={leaveOpen} onOpenChange={setLeaveOpen}><DialogContent><DialogHeader><DialogTitle>本次练习尚未存档</DialogTitle><DialogDescription>返回将放弃当前录音与计时。如需保留，请结束并保存。</DialogDescription></DialogHeader><div className="flex flex-wrap justify-end gap-2"><Button variant="ghost" onClick={() => setLeaveOpen(false)}>继续练习</Button><Button variant="outline" onClick={() => void leave()}>放弃并返回</Button><Button onClick={() => void finish()} disabled={!score}>结束并保存</Button></div></DialogContent></Dialog>
    </div>
  )
}
