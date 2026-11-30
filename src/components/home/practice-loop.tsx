'use client'

import { useEffect, useMemo, useState } from 'react'
import { Archive, ArrowRight, BookOpen, CheckCircle2, Loader2, MessageSquareText, Play, RotateCcw } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { DemoUser } from '@/lib/user-context'
import type { PracticeRecord, PracticeTask } from '@/lib/teaching-types'
import { buildPracticeLoopSnapshot } from './practice-loop-data'

interface PracticeLoopProps {
  user: DemoUser | null
  loading: boolean
  onNavigate: (href: string) => void
}

interface PracticeLoopData {
  records: PracticeRecord[]
  tasks: PracticeTask[]
  feedbackUnavailable: boolean
}

const FLOW = [
  { label: '选谱', icon: BookOpen },
  { label: '练习', icon: Play },
  { label: '档案', icon: Archive },
  { label: '反馈', icon: MessageSquareText },
  { label: '再练', icon: RotateCcw },
]

async function readJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', signal })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
      ? body.error
      : '暂时无法读取练习数据'
    throw new Error(message)
  }
  return body as T
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return minutes ? `${minutes} 分 ${remainder} 秒` : `${remainder} 秒`
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(value))
}

export function PracticeLoop({ user, loading, onNavigate }: PracticeLoopProps) {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<PracticeLoopData>({ records: [], tasks: [], feedbackUnavailable: false })
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!open) return
    if (!user) {
      setData({ records: [], tasks: [], feedbackUnavailable: false })
      setStatus('idle')
      return
    }

    const controller = new AbortController()
    setStatus('loading')
    const practicePath = user.role === 'teacher'
      ? `/api/practice?student_id=${encodeURIComponent(user.id)}`
      : '/api/practice'

    void Promise.allSettled([
      readJson<PracticeRecord[]>(practicePath, controller.signal),
      user.role === 'student'
        ? readJson<PracticeTask[]>('/api/tasks', controller.signal)
        : Promise.resolve([] as PracticeTask[]),
    ]).then(([practiceResult, taskResult]) => {
      if (controller.signal.aborted) return
      if (practiceResult.status === 'rejected') {
        setStatus('error')
        return
      }
      setData({
        records: practiceResult.value,
        tasks: taskResult.status === 'fulfilled' ? taskResult.value : [],
        feedbackUnavailable: taskResult.status === 'rejected',
      })
      setStatus('ready')
    })

    return () => controller.abort()
  }, [user, reloadKey, open])

  const snapshot = useMemo(() => buildPracticeLoopSnapshot(data.records, data.tasks), [data])
  const feedbackTaskHref = snapshot.latestFeedback ? `/tasks/${encodeURIComponent(snapshot.latestFeedback.task.id)}` : '/tasks'
  const flowHrefs = [
    '/practice',
    snapshot.latestPracticeHref === '/practice' ? '/practice?tab=queue' : snapshot.latestPracticeHref,
    '/practice?tab=history',
    feedbackTaskHref,
    snapshot.latestFeedbackHref !== '/tasks' ? snapshot.latestFeedbackHref : snapshot.latestPracticeHref,
  ]

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button variant="outline" className="journey-progress-trigger"><Archive className="size-4" />我的练习</Button></DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>我的练习</DialogTitle><DialogDescription>{user ? '查看最近练习和教师反馈，回到相应曲目继续练。' : '从曲库选一首曲子，开始今天的练习。'}</DialogDescription></DialogHeader>
      <ol aria-label="练琴成长流程" className="mt-3 grid grid-cols-5 gap-1">
        {FLOW.map((step, index) => (
          <li key={step.label} className="relative min-w-0">
            <button type="button" onClick={() => onNavigate(flowHrefs[index])} className="group flex w-full flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <span className="grid size-7 place-items-center rounded-full border border-primary/30 bg-primary/5 text-primary"><step.icon className="size-3.5" /></span>
              <span>{step.label}</span>
            </button>
            {index < FLOW.length - 1 && <ArrowRight aria-hidden="true" className="absolute -right-1 top-4 size-2.5 text-primary/40" />}
          </li>
        ))}
      </ol>

      {loading || status === 'loading' ? (
        <div className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-border/70 bg-card/70 py-8 text-xs text-muted-foreground"><Loader2 className="size-4 animate-spin" />正在读取你的练习进度…</div>
      ) : !user ? (
        <div className="mt-3 rounded-xl border border-border/70 bg-card/70 p-3">
          <p className="text-sm font-medium text-foreground">登录后接续上次练习</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">访客可以先浏览；登录后，这里会显示你真实的练习档案和教师反馈。</p>
          <Button size="sm" className="mt-3 w-full" onClick={() => onNavigate('/practice')}>浏览曲库<ArrowRight className="size-3.5" /></Button>
        </div>
      ) : status === 'error' ? (
        <div role="alert" className="mt-3 rounded-xl border border-destructive/40 bg-card/70 p-3">
          <p className="text-sm text-destructive">练习进度暂时无法读取。</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => setReloadKey(value => value + 1)}>重新读取</Button>
        </div>
      ) : (
        <div className="mt-3 grid gap-2">
          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] tracking-[0.16em] text-primary">最近一次练习</p>
                {snapshot.latestPractice ? <>
                  <p className="mt-1 truncate text-sm font-medium text-foreground">《{snapshot.latestPractice.piece_title}》</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDate(snapshot.latestPractice.started_at)} · {formatDuration(snapshot.latestPractice.duration_seconds)}</p>
                </> : <p className="mt-1 text-xs leading-relaxed text-muted-foreground">还没有练习档案，先从一首喜欢的曲子开始。</p>}
              </div>
              <button type="button" onClick={() => onNavigate(snapshot.latestPracticeHref)} className="shrink-0 text-xs text-primary hover:underline">{snapshot.latestPractice?.score_id ? '继续练' : '去选谱'}</button>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-card/70 p-3">
            <p className="flex items-center gap-1.5 text-[10px] tracking-[0.16em] text-primary"><CheckCircle2 className="size-3" />教师反馈</p>
            {user.role === 'teacher' ? (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">教师账号可在练习任务中查看并评阅学生提交。</p>
            ) : data.feedbackUnavailable ? (
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">教师反馈暂时无法读取，请稍后重试。</p>
            ) : snapshot.latestFeedback ? <>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <p className="truncate text-sm font-medium text-foreground">{snapshot.latestFeedback.task.title}</p>
                {snapshot.latestFeedback.submission.grade !== null && <strong className="shrink-0 text-sm text-primary">{snapshot.latestFeedback.submission.grade} 分</strong>}
              </div>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{snapshot.latestFeedback.submission.feedback || '教师已完成评分，未填写文字评语。'}</p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <button type="button" onClick={() => onNavigate(feedbackTaskHref)} className="text-xs text-primary hover:underline">查看完整评阅</button>
                <button type="button" onClick={() => onNavigate(snapshot.latestFeedbackHref)} className="text-xs text-primary hover:underline">按反馈再练</button>
              </div>
            </> : (
              <div className="mt-1 flex items-end justify-between gap-3">
                <p className="text-xs leading-relaxed text-muted-foreground">还没有已评阅反馈，提交任务后会显示在这里。</p>
                <button type="button" onClick={() => onNavigate('/tasks')} className="shrink-0 text-xs text-primary hover:underline">查看任务</button>
              </div>
            )}
          </div>
        </div>
      )}
      </DialogContent>
    </Dialog>
  )
}
