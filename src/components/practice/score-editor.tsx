'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, FileMusic, Loader2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Score } from '@/lib/teaching-types'
import { SCORE_PERIODS, SCORE_STYLES, SCORE_TYPES, scoreClassificationValue, type ScorePeriod, type ScoreStyle, type ScoreType } from '@/lib/score-classification'
import type { Classroom } from '@/lib/class-types'
import { getScorePages, MAX_SCORE_PAGES } from '@/lib/score-pages'
import { uploadScorePages, type ScoreUploadPage, type UploadedScoreFile } from './score-upload'
import { ScoreCoverUpload } from './score-cover-upload'
import { createScoreCoverCleanup } from './score-cover-cleanup'
import type { ScorePdfPreviewPage } from './score-pdf'
import { formatScorePdfRange } from './score-pdf-selection'
import { ScorePdfPicker } from './score-pdf-picker'
import { ScoreBatchList } from './score-batch-list'
import { getAutomaticScoreCover, getUploadedScoreCover } from './score-file-cover'
import { DEPLOYMENT_UPLOAD_LIMIT, UPLOAD_LIMIT_LABEL } from './score-pdf-upload'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'

interface Draft {
  id: string
  pages: ScoreUploadPage[]
  pdf?: { source: File; preview: ScorePdfPreviewPage[]; selected: number[] }
  cover_file: File | null
  cover: UploadedScoreFile | null
  autoCover: boolean
  title: string
  composer: string
  category: Score['category'] | ''
  score_type?: ScoreType | null
  period?: ScorePeriod | null
  score_style?: ScoreStyle | null
  tips: string
  published: boolean
  target_classes: string[]
  status: 'pending' | 'saving' | 'done' | 'error'
  error: string
}

const scoreFileTypes = 'image/*,application/pdf,.pdf'
const isPdf = (file: { type: string; name: string }) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
const makePage = (file: File): ScoreUploadPage => ({ id: crypto.randomUUID(), file, uploaded: null })
const MAX_UPLOAD_FILE_SIZE = DEPLOYMENT_UPLOAD_LIMIT

function makeDraft(files: File[], title = files[0].name.replace(/\.[^.]+$/, '')): Draft {
  return {
    id: crypto.randomUUID(), pages: files.map(makePage), title, composer: '',
    cover_file: null, cover: null, autoCover: true,
    category: '', tips: '', published: false, target_classes: [], status: 'pending', error: '',
  }
}

async function responseJson<T>(res: Response): Promise<T> {
  const data: unknown = await res.json()
  if (!res.ok) {
    const message = typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string' ? data.error : '保存失败，请重试'
    throw new Error(message)
  }
  return data as T
}

export function ScoreEditor({ userId, score, isTeacher, classNames, onClose, onSaved, embedded = false, headerActions, onSavingChange }: {
  userId: string
  score: Score | null
  isTeacher: boolean
  classNames: string[]
  onClose: () => void
  onSaved: (savedScore?: Score) => void
  embedded?: boolean
  headerActions?: ReactNode
  onSavingChange?: (saving: boolean) => void
}) {
  const [drafts, setDrafts] = useState<Draft[]>(() => score ? [{
    id: score.id,
    pages: getScorePages(score).map((page, index) => ({ id: `${score.id}-${index}`, file: null, uploaded: { fileId: page.file_id ?? '', url: page.image_url ?? '', name: page.file_name ?? `原琴谱第 ${index + 1} 页`, type: page.file_type ?? '' } })),
    cover_file: null, cover: score.cover_file_id ? { fileId: score.cover_file_id, url: score.cover_url ?? '', name: '当前曲目封面', type: '' } : null, autoCover: !score.cover_file_id,
    title: score.title, composer: score.composer, category: score.category ?? '',
    tips: score.tips ?? '', published: score.published, target_classes: score.target_classes ?? [], status: 'pending', error: '',
  }] : [])
  const [uploadMode, setUploadMode] = useState('grouped')
  const [batchIndex, setBatchIndex] = useState(0)
  const [saveStage, setSaveStage] = useState<string | null>(null)
  const saving = saveStage !== null
  const saveInProgress = useRef(false)
  const [usePdfCover, setUsePdfCover] = useState(false)
  const [pdfProgress, setPdfProgress] = useState('')
  const [pdfError, setPdfError] = useState('')
  const [pdfPreview, setPdfPreview] = useState<{ draft?: Draft; file: File; pages: ScorePdfPreviewPage[] } | null>(null)
  const pdfImport = useRef<AbortController | null>(null)
  const pdfBusy = Boolean(pdfProgress || pdfPreview)
  const [teacherClassNames, setTeacherClassNames] = useState<string[]>([])
  const [classLoading, setClassLoading] = useState(isTeacher)
  const [classError, setClassError] = useState('')
  const [classReload, setClassReload] = useState(0)
  const mounted = useRef(true)
  const [coverCleanup] = useState(() => createScoreCoverCleanup(async file => {
    const response = await fetch('/api/upload', { method: 'DELETE', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: file.fileId, receipt: file.receipt }) })
    return response.ok || response.status === 409
  }))
  const [pageCleanup] = useState(() => createScoreCoverCleanup(async file => {
    const response = await fetch('/api/upload', { method: 'DELETE', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file_id: file.fileId, receipt: file.receipt }) })
    return response.ok || response.status === 409
  }))
  const [preUpload, setPreUpload] = useState<Record<string, { done: number; total: number }>>({})
  const inFlightUploads = useRef(new Map<string, Promise<UploadedScoreFile>>())
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false; pdfImport.current?.abort(); coverCleanup.discardAll(); pageCleanup.discardAll() }
  }, [coverCleanup, pageCleanup])
  useEffect(() => {
    if (!isTeacher) return
    const controller = new AbortController()
    setClassLoading(true)
    setClassError('')
    fetch('/api/classes', { signal: controller.signal })
      .then(responseJson<Classroom[]>)
      .then((data) => setTeacherClassNames(data.map((item) => item.name)))
      .catch((error: unknown) => { if (!controller.signal.aborted) setClassError(error instanceof Error ? error.message : '读取班级失败，请重试') })
      .finally(() => { if (!controller.signal.aborted) setClassLoading(false) })
    return () => controller.abort()
  }, [isTeacher, userId, classReload])
  const availableClassNames = [...new Set([...classNames, ...teacherClassNames, ...(score?.target_classes ?? [])])].sort()
  const completed = drafts.filter((d) => d.status === 'done').length
  const pending = drafts.filter((d) => d.status !== 'done')
  const batch = isTeacher && !score && drafts.length > 1
  const selectedIndex = Math.min(batchIndex, drafts.length - 1)
  const visibleDrafts = batch ? drafts.slice(selectedIndex, selectedIndex + 1) : drafts
  const update = (id: string, patch: Partial<Draft>) => setDrafts((all) => all.map((d) => d.id === id ? { ...d, ...patch } : d))
  const close = () => { pdfImport.current?.abort(); coverCleanup.discardAll(); pageCleanup.discardAll(); onClose() }
  const uploadPage = (draftId: string, page: ScoreUploadPage): Promise<UploadedScoreFile> => {
    const cached = inFlightUploads.current.get(page.id)
    if (cached) return cached
    if (!page.file) return Promise.reject(new Error('请为每一页选择琴谱图片'))
    const body = new FormData()
    body.append('file', page.file)
    body.append('user_id', userId)
    body.append('purpose', 'score-page')
    const signal = AbortSignal.timeout(120_000)
    const promise = fetch('/api/upload', { method: 'POST', body, signal })
      .then(responseJson<UploadedScoreFile>)
      .then(uploaded => {
        pageCleanup.uploaded(uploaded)
        if (mounted.current) setDrafts(all => all.map(item => item.id === draftId ? { ...item, pages: item.pages.map(p => p.id === page.id ? { ...p, uploaded } : p) } : item))
        return uploaded
      })
      .catch((error: unknown) => {
        inFlightUploads.current.delete(page.id)
        if (signal.aborted) throw new Error('上传琴谱超时，请重试。')
        throw error
      })
    inFlightUploads.current.set(page.id, promise)
    return promise
  }
  const preUploadDraft = (draftId: string, pages: ScoreUploadPage[]) => {
    const todo = pages.filter(page => !page.uploaded && page.file)
    if (!todo.length) return
    let done = 0
    setPreUpload(prev => ({ ...prev, [draftId]: { done: 0, total: todo.length } }))
    for (const page of todo) {
      void uploadPage(draftId, page)
        .catch(() => {})
        .finally(() => {
          done += 1
          setPreUpload(prev => {
            if (!prev[draftId]) return prev
            if (done >= todo.length) {
              const rest = { ...prev }
              delete rest[draftId]
              return rest
            }
            return { ...prev, [draftId]: { done, total: todo.length } }
          })
        })
    }
  }
  const changeCover = (draft: Draft, file: File | null) => {
    coverCleanup.discard(draft.cover?.fileId)
    update(draft.id, { cover_file: file, cover: null, autoCover: false, status: 'pending', error: '' })
  }
  const properties = (draft: Draft) => <div className="grid gap-4 sm:grid-cols-2">
    <div className="space-y-2"><Label htmlFor={`title-${draft.id}`}>曲名 *</Label><Input id={`title-${draft.id}`} value={draft.title} onChange={(e) => update(draft.id, { title: e.target.value })} /></div>
    <div className="space-y-2"><Label htmlFor={`composer-${draft.id}`}>作曲家 *</Label><Input id={`composer-${draft.id}`} value={draft.composer} onChange={(e) => update(draft.id, { composer: e.target.value })} /></div>
    <div className="space-y-2"><Label>分类 *</Label><Select value={draft.category} onValueChange={(v: Score['category']) => update(draft.id, { category: v })}><SelectTrigger className="w-full"><SelectValue placeholder="选择国内 / 国外" /></SelectTrigger><SelectContent><SelectItem value="domestic">国内</SelectItem><SelectItem value="foreign">国外</SelectItem></SelectContent></Select></div>
    <div className="space-y-2"><Label htmlFor={`score-type-${draft.id}`}>类型（选填）</Label><Select value={(draft.score_type === undefined ? scoreClassificationValue(SCORE_TYPES, score?.score_type) : draft.score_type) ?? 'none'} onValueChange={value => update(draft.id, { score_type: scoreClassificationValue(SCORE_TYPES, value) })}><SelectTrigger id={`score-type-${draft.id}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">未设置</SelectItem>{SCORE_TYPES.map(type => <SelectItem key={type} value={type}>{type}</SelectItem>)}</SelectContent></Select></div>
    <div className="space-y-2"><Label htmlFor={`period-${draft.id}`}>时期（选填）</Label><Select value={(draft.period === undefined ? scoreClassificationValue(SCORE_PERIODS, score?.period) : draft.period) ?? 'none'} onValueChange={value => update(draft.id, { period: scoreClassificationValue(SCORE_PERIODS, value) })}><SelectTrigger id={`period-${draft.id}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">未设置</SelectItem>{SCORE_PERIODS.map(period => <SelectItem key={period} value={period}>{period}</SelectItem>)}</SelectContent></Select></div>
    <div className="space-y-2"><Label htmlFor={`score-style-${draft.id}`}>风格（选填）</Label><Select value={(draft.score_style === undefined ? scoreClassificationValue(SCORE_STYLES, score?.score_style) : draft.score_style) ?? 'none'} onValueChange={value => update(draft.id, { score_style: scoreClassificationValue(SCORE_STYLES, value) })}><SelectTrigger id={`score-style-${draft.id}`} className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">未设置</SelectItem>{SCORE_STYLES.map(style => <SelectItem key={style} value={style}>{style}</SelectItem>)}</SelectContent></Select></div>
  </div>

  const changePages = (id: string, change: (pages: ScoreUploadPage[]) => ScoreUploadPage[]) => {
    const draft = drafts.find(item => item.id === id)
    if (!draft) return
    const pages = change(draft.pages)
    const removed = draft.pages.filter(page => !pages.some(next => next.id === page.id))
    for (const page of removed) if (page.uploaded) pageCleanup.discard(page.uploaded.fileId)
    const newFirst = draft.autoCover && draft.pages[0]?.id !== pages[0]?.id
    if (newFirst) coverCleanup.discard(draft.cover?.fileId)
    update(id, { pages, pdf: undefined, ...(newFirst && { cover: null, cover_file: null }), status: 'pending', error: '' })
  }
  const runPdf = async (label: string, run: (signal: AbortSignal, progress: (done: number, total: number) => void) => Promise<void>, unit = '页') => {
    if (pdfImport.current) return
    const controller = new AbortController()
    pdfImport.current = controller
    setPdfError('')
    setPdfProgress(`${label}…`)
    try {
      await run(controller.signal, (done, total) => {
        if (!controller.signal.aborted) setPdfProgress(`${label}：${done} / ${total} ${unit}`)
      })
    } catch (error: unknown) {
      if (!controller.signal.aborted) setPdfError(error instanceof Error ? error.message : 'PDF 处理失败，请重试。')
    } finally {
      if (pdfImport.current === controller) {
        pdfImport.current = null
        if (mounted.current) setPdfProgress('')
      }
    }
  }
  const cancelPdfWork = () => {
    pdfImport.current?.abort()
    pdfImport.current = null
    setPdfProgress('')
  }
  const openPdfPicker = (file: File) => runPdf('正在识别 PDF 谱页', async (signal, progress) => {
    const { scanScorePdf } = await import('./score-pdf')
    const pages = await scanScorePdf(file, signal, progress)
    if (!signal.aborted) {
      setUsePdfCover(true)
      setPdfPreview({ file, pages })
    }
  })
  const confirmPdf = (groups: number[][]) => {
    if (!pdfPreview) return
    const { file, pages, draft } = pdfPreview
    void runPdf('正在将谱页转为图片', async (signal, progress) => {
      const { extractScorePageImages } = await import('./score-pdf')
      if (signal.aborted) return
      const groupFiles = await extractScorePageImages(file, groups, pages.length, signal, progress)
      if (signal.aborted) return
      const cover = usePdfCover && groups[0][0] !== 1 ? await getUploadedScoreCover(file, signal) : null
      if (signal.aborted) return
      const keepCover = draft && !usePdfCover && !draft.autoCover
      if (!keepCover) coverCleanup.discard(draft?.cover?.fileId)
      const title = draft?.title ?? file.name.replace(/\.pdf$/i, '')
      const pieces = groupFiles.map((pieceFiles, index): Draft => ({
        ...(draft ?? makeDraft(pieceFiles)),
        id: index === 0 && draft ? draft.id : crypto.randomUUID(),
        title: groupFiles.length === 1 ? title : `${title}（曲目 ${index + 1}）`,
        pages: pieceFiles.map(makePage),
        pdf: { source: file, preview: pages, selected: groups[index] },
        cover_file: index === 0 ? (keepCover ? draft.cover_file : cover) : null,
        cover: index === 0 && keepCover ? draft.cover : null,
        autoCover: index !== 0 || (!keepCover && !cover),
        status: 'pending', error: '',
      }))
      setDrafts(all => draft ? all.flatMap(item => item.id === draft.id ? pieces : [item]) : [...all, ...pieces])
      for (const piece of pieces) preUploadDraft(piece.id, piece.pages)
      setPdfPreview(null)
    }, '份')
  }

  const chooseFileCover = (draft: Draft) => {
    const file = draft.pages[0]?.file
    if (!file) return
    void runPdf('正在提取文件封面', async signal => {
      const cover = await getUploadedScoreCover(file, signal)
      if (signal.aborted) return
      if (!cover) throw new Error('无法提取首页，可以使用默认图片或手动上传封面')
      changeCover(draft, cover)
    })
  }

  const importPdfs = (files: File[], draftId?: string) => {
    if (!files.length) return
    void runPdf('正在将 PDF 谱页转为图片', async (signal, progress) => {
      const { scorePdfPageCount, extractScorePageImages } = await import('./score-pdf')
      const oversize: string[] = []
      for (const file of files) {
        if (signal.aborted) return
        const total = await scorePdfPageCount(file, signal)
        if (signal.aborted) return
        if (total > MAX_SCORE_PAGES) {
          oversize.push(`${file.name}（${total} 页）`)
          continue
        }
        const selectedPages = Array.from({ length: total }, (_, index) => index + 1)
        const groupFiles = await extractScorePageImages(file, [selectedPages], total, signal, progress)
        if (signal.aborted) return
        const images = groupFiles[0]
        if (!images.length) continue
        if (draftId) {
          const added = images.map(makePage)
          changePages(draftId, pages => [...pages, ...added])
          preUploadDraft(draftId, added)
          continue
        }
        const piece = makeDraft(images, file.name.replace(/\.pdf$/i, ''))
        setDrafts(all => [...all, piece])
        preUploadDraft(piece.id, piece.pages)
      }
      if (oversize.length) setPdfError(`${oversize.length} 份 PDF 未加入队列（单份最多 ${MAX_SCORE_PAGES} 页）：${oversize.slice(0, 5).join('、')}${oversize.length > 5 ? ' 等' : ''}`)
    }, '份')
  }

  const chooseFiles = (files: FileList | null, draftId?: string) => {
    if (!files?.length || pdfBusy || pdfImport.current || saving) return
    let selected = Array.from(files)
    setPdfError('')
    const pdfs = selected.filter(isPdf)
    // 多份 PDF 一律整份逐页转图，每份单独成一首；单份 PDF 保留原交互
    // （学生先确认页码，教师整份转图）。学生上传个人琴谱同样支持批量 PDF。
    if (pdfs.length && (draftId || pdfs.length > 1 || isTeacher || selected.length > 1)) {
      importPdfs(pdfs, draftId)
      selected = selected.filter(file => !isPdf(file))
      if (!selected.length) return
    }
    if (isTeacher && !draftId && selected.length > 1 && uploadMode === 'separate') {
      const rejected = selected.filter(file => file.size > MAX_UPLOAD_FILE_SIZE || !file.type.startsWith('image/'))
      if (rejected.length) {
        const skipped = new Set(rejected)
        selected = selected.filter(file => !skipped.has(file))
        setPdfError(`${rejected.length} 个图片文件未加入队列（仅支持 ${UPLOAD_LIMIT_LABEL} 以内的图片）：${rejected.slice(0, 5).map(file => file.name).join('、')}${rejected.length > 5 ? ' 等' : ''}`)
        if (!selected.length) return
      }
    }
    if (!isTeacher && selected.some(isPdf)) {
      if (draftId || selected.length !== 1) {
        setPdfError('请单独选择一份 PDF，然后选择要保存的页码。')
        return
      }
      void openPdfPicker(selected[0])
      return
    }
    if (selected.some((file) => file.size > MAX_UPLOAD_FILE_SIZE)) {
      toast.error(`单个琴谱文件不能超过 ${UPLOAD_LIMIT_LABEL}`)
      return
    }
    if (selected.some((file) => !file.type.startsWith('image/') && (!isTeacher || !isPdf(file)))) {
      toast.error(isTeacher ? '请选择图片或 PDF 琴谱' : '个人琴谱请选择图片文件')
      return
    }
    const existingPages = draftId ? drafts.find((draft) => draft.id === draftId)?.pages ?? [] : []
    const independentPdfs = isTeacher && !draftId && selected.every(isPdf)
    const grouped = !!draftId || (uploadMode === 'grouped' && !independentPdfs)
    if (grouped && existingPages.length + selected.length > MAX_SCORE_PAGES) {
      toast.error(`每份琴谱最多添加 ${MAX_SCORE_PAGES} 张图片`)
      return
    }
    if (grouped && existingPages.length + selected.length > 1 && (selected.some(file => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) || existingPages.some(page => (page.uploaded?.type ?? page.file?.type) === 'application/pdf' || (page.uploaded?.name ?? page.file?.name)?.toLowerCase().endsWith('.pdf')))) {
      toast.error('多页琴谱请选择图片；PDF 请作为一份独立琴谱上传')
      return
    }
    if (draftId) {
      const added = selected.map(makePage)
      changePages(draftId, (pages) => [...pages, ...added])
      preUploadDraft(draftId, added)
      return
    }
    const groups = grouped ? [selected] : selected.map(file => [file])
    if (isTeacher && !grouped) {
      const names = [...drafts.map(draft => draft.title), ...selected.map(file => file.name.replace(/\.[^.]+$/, ''))]
      if (new Set(names).size < names.length) toast.info('队列含同名曲目，将分别保存，可逐首修改曲名')
    }
    const newcomers = groups.map(files => makeDraft(files))
    setDrafts((all) => [...all, ...newcomers])
    for (const draft of newcomers) preUploadDraft(draft.id, draft.pages)
  }

  const save = async () => {
    if (pdfBusy || pdfImport.current || saveInProgress.current) return
    const invalid = new Set(pending.filter(draft => !draft.title.trim() || !draft.composer.trim() || !draft.category || !draft.pages.length).map(draft => draft.id))
    if (invalid.size) {
      setDrafts(all => all.map(draft => invalid.has(draft.id) ? { ...draft, status: 'error', error: '请补全曲名、作曲家、分类，并选择琴谱文件' } : draft))
      setBatchIndex(drafts.findIndex(draft => invalid.has(draft.id)))
      toast.error(`${invalid.size} 份琴谱需要补全必填内容`)
      if (!batch || invalid.size === pending.length) return
    }
    saveInProgress.current = true
    setSaveStage('准备保存琴谱…')
    onSavingChange?.(true)
    coverCleanup.beginSave()
    const saveRequest = async <T,>(step: string, url: string, options: RequestInit): Promise<T> => {
      setSaveStage(`正在${step}…`)
      const signal = AbortSignal.timeout(120_000)
      try {
        const res = await fetch(url, { ...options, signal })
        if (res.status === 413) {
          const data: unknown = await res.json().catch(() => null)
          const apiError = typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string' ? data.error : ''
          const detail = apiError || (typeof data === 'object' && data !== null && 'error_message' in data && typeof data.error_message === 'string' ? data.error_message : '')
          throw new Error(detail ? `${detail}${apiError ? '' : '，请压缩文件后重试。'}` : `文件过大，线上环境单文件限制约 16MB，请压缩或减小扫描分辨率后重试。`)
        }
        return await responseJson<T>(res)
      } catch (error: unknown) {
        if (signal.aborted) throw new Error(`${step}超时，请重试。`)
        throw error
      }
    }
    let successes = 0
    let lastSaved: Score | undefined
    for (const draft of pending) {
      if (!mounted.current) break
      if (invalid.has(draft.id)) continue
      update(draft.id, { status: 'saving', error: '' })
      try {
const uploadedPages = await uploadScorePages(draft.pages, async (file, pageNumber) => {
          const page = draft.pages[pageNumber - 1]
          const inflight = page && page.file === file ? inFlightUploads.current.get(page.id) : undefined
          if (inflight) return inflight
          const body = new FormData()
          body.append('file', file)
          body.append('user_id', userId)
          body.append('purpose', 'score-page')
          return saveRequest<UploadedScoreFile>(`上传第 ${pageNumber} / ${draft.pages.length} 页`, '/api/upload', { method: 'POST', body })
        }, (id, uploaded) => setDrafts(all => all.map(item => item.id === draft.id ? { ...item, pages: item.pages.map(page => page.id === id ? { ...page, uploaded } : page) } : item)))
        let cover = draft.cover
        const firstFile = draft.pages[0]?.file
        let coverFile = draft.cover_file
        if (!cover && !coverFile && draft.autoCover && firstFile) {
          setSaveStage('正在生成琴谱封面…')
          coverFile = await getAutomaticScoreCover(firstFile)
          if (!coverFile) update(draft.id, { autoCover: false })
        }
        if (coverFile && !cover) {
          const body = new FormData()
          body.append('file', coverFile)
          body.append('user_id', userId)
          body.append('purpose', 'score-cover')
          cover = await saveRequest<UploadedScoreFile>('上传琴谱封面', '/api/upload', { method: 'POST', body })
          coverCleanup.uploaded(cover)
          if (!mounted.current) coverCleanup.discard(cover.fileId)
          update(draft.id, { cover })
        }
        const uploaded = uploadedPages[0]
        const saved = await saveRequest<Score & { warning?: string }>('保存琴谱记录', score ? `/api/scores/${score.id}?user_id=${userId}` : '/api/scores', {
          method: score ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: draft.id, user_id: userId, title: draft.title.trim(), composer: draft.composer.trim(),
            category: draft.category, score_type: draft.score_type, period: draft.period, score_style: draft.score_style,
            cover_file_id: cover?.fileId || null, cover_receipt: cover?.receipt,
            tips: draft.tips.trim() || null, published: isTeacher && draft.published, target_classes: isTeacher ? draft.target_classes : [],
            image_url: uploaded?.fileId ? null : uploaded?.url, file_id: uploaded?.fileId || null, file_name: uploaded?.name, file_type: uploaded?.type,
            pages: uploadedPages.map(file => ({ image_url: file.fileId ? null : file.url, file_id: file.fileId || null, file_name: file.name, file_type: file.type, upload_receipt: file.receipt })),
          }),
        })
        coverCleanup.saved(cover?.fileId)
        for (const file of uploadedPages) pageCleanup.saved(file.fileId)
        lastSaved = saved
        if (saved.warning) toast.warning(saved.warning)
        update(draft.id, { status: 'done' })
        successes += 1
      } catch (error: unknown) {
        update(draft.id, { status: 'error', error: error instanceof Error ? error.message : '保存失败，请重试' })
      }
    }
    coverCleanup.endSave()
    saveInProgress.current = false
    setSaveStage(null)
    onSavingChange?.(false)
    if (successes && mounted.current) {
      onSaved(lastSaved)
      toast.success(`已保存 ${successes} 份琴谱`)
      if (drafts.length === 1 && !embedded) close()
    }
  }

  const content = <>
        {embedded ? <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4"><div><h2 className="text-sm font-semibold">编辑琴谱信息</h2><p className="mt-1 text-xs text-muted-foreground">曲目封面与练习谱面分别维护</p></div><div className="flex shrink-0 items-center gap-1">{headerActions}<Button type="button" size="icon" variant="ghost" aria-label="关闭琴谱编辑面板" disabled={saving} onClick={close}><X className="size-4" /></Button></div></div> : <DialogHeader>
          <DialogTitle>{score ? '编辑琴谱属性与文件' : isTeacher ? '上传琴谱' : '上传个人琴谱'}</DialogTitle>
          <DialogDescription>{score ? '可追加、移除或调整谱页顺序。' : isTeacher ? '可一次选择多份 PDF，每个文件逐页转为图片后单独保存为一首曲目，默认未发布。图片可以合为一首，也可以分首上传。' : '可一次选择多份 PDF，每个文件逐页转为图片后单独成为一首；只选一份 PDF 时先确认页码。个人琴谱仅本人可见，保存后自动加入「我要练」。'}{isTeacher ? `每首最多 ${MAX_SCORE_PAGES} 张谱图` : `每首最多 ${MAX_SCORE_PAGES} 页`}；PDF 不限大小，图片单张不超过 {UPLOAD_LIMIT_LABEL}。</DialogDescription>
        </DialogHeader>}
        <div className={embedded ? 'min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4' : 'space-y-4'}>
        {!score && <div className="space-y-2"><Label htmlFor="score-upload-mode">上传方式</Label><Select value={uploadMode} disabled={saving || pdfBusy} onValueChange={setUploadMode}><SelectTrigger id="score-upload-mode" className="w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="grouped">一份多页琴谱（多张图片属于同一首曲目）</SelectItem><SelectItem value="separate">批量独立琴谱（每个文件为一首曲目）</SelectItem></SelectContent></Select></div>}
        {(!embedded || !score) && <label className={`flex cursor-pointer items-center justify-center gap-3 rounded-lg border border-dashed border-primary/40 bg-primary/5 p-5 text-sm text-primary ${saving || pdfBusy ? 'pointer-events-none opacity-50' : ''}`}>
          <Upload className="h-5 w-5" />
          {score ? '追加谱页（可多选）' : !isTeacher ? '选择琴谱图片，或多份 PDF（每份曲目单独成谱）' : uploadMode === 'grouped' ? '选择一首曲目的全部图片，或一份 PDF（整份转图）' : '选择多份独立琴谱文件（可多选 PDF 和图片）'}
          <input type="file" aria-label={score ? '追加琴谱页面' : '选择琴谱文件'} accept={isTeacher || !score ? scoreFileTypes : 'image/*'} multiple disabled={saving || pdfBusy} className="hidden" onChange={(event) => { chooseFiles(event.target.files, score?.id); event.target.value = '' }} />
        </label>}
        {pdfProgress && <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground"><p role="status">{pdfProgress}</p><Button type="button" variant="ghost" size="sm" onClick={cancelPdfWork}>取消处理</Button></div>}
        {pdfError && <p role="alert" className="text-sm text-destructive">{pdfError}</p>}
        {pdfPreview && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={usePdfCover} onChange={event => setUsePdfCover(event.target.checked)} disabled={Boolean(pdfProgress)} />首曲使用 PDF 原首页作封面，其余曲目使用各自的首页</label>}
        {pdfPreview && <ScorePdfPicker name={pdfPreview.file.name} pages={pdfPreview.pages} initialSelection={pdfPreview.draft?.pdf?.selected} busy={Boolean(pdfProgress)} onCancel={() => { setPdfPreview(null); setPdfError('') }} onConfirm={confirmPdf} />}
        {isTeacher && classError && <div role="alert" className="flex items-center gap-2 text-sm text-destructive"><span>读取已创建班级失败：{classError}，可继续使用当前已知班级。</span><Button type="button" variant="outline" size="sm" onClick={() => setClassReload((value) => value + 1)}>重试</Button></div>}
        {batch && <ScoreBatchList drafts={drafts} index={selectedIndex} onSelect={setBatchIndex} saving={saving} onFill={(composer, category) => {
          setDrafts(all => all.map(draft => draft.status === 'done' ? draft : { ...draft, composer: draft.composer.trim() || composer, category: draft.category || category }))
        }} />}
        <div className="space-y-5">
          {visibleDrafts.map((draft, offset) => {
            const index = batch ? selectedIndex : offset
            const firstPage = draft.pages[0]?.file ?? draft.pages[0]?.uploaded
            const originalPdf = draft.pages.length === 1 && firstPage && isPdf(firstPage)
            const pdf = draft.pdf
            return (
            <fieldset key={draft.id} disabled={saving || pdfBusy || draft.status === 'done'} className={embedded ? 'flex min-w-0 flex-col gap-4' : 'space-y-4 rounded-lg border border-border bg-card p-4'}>
              <div className="flex items-center gap-2 text-sm">
                {draft.status === 'done' ? <Check className="h-4 w-4 text-primary" /> : <FileMusic className="h-4 w-4 text-primary" />}
                <span className="min-w-0 flex-1 truncate">{index + 1}. {draft.title || '未命名琴谱'} · {draft.pdf ? `PDF · ${draft.pdf.selected.length} 页` : originalPdf ? 'PDF 原件' : String(draft.pages.length) + ' 页'}</span>
                {draft.status === 'done' && <span className="text-primary">已保存</span>}
                {!score && draft.status !== 'done' && <Button type="button" variant="ghost" size="sm" onClick={() => { coverCleanup.discard(draft.cover?.fileId); for (const page of draft.pages) if (page.uploaded) pageCleanup.discard(page.uploaded.fileId); setDrafts((all) => all.filter((d) => d.id !== draft.id)) }}>移除</Button>}
              </div>
              {embedded && properties(draft)}
              <div className={embedded ? 'score-editor-cover' : undefined}>
                <ScoreCoverUpload id={draft.id} title={draft.title} composer={draft.composer} file={draft.cover_file} coverUrl={draft.cover?.url || null} hasCover={Boolean(draft.cover)} disabled={saving || draft.status === 'done'} onChoose={file => changeCover(draft, file)} onRemove={() => changeCover(draft, null)} />
                {draft.pages[0]?.file && draft.status !== 'done' && <div className="mt-1 flex flex-wrap items-center gap-2">
                  {draft.autoCover && !draft.cover && !draft.cover_file && <><span className="text-xs text-muted-foreground">保存时将从文件首页生成封面</span><Button type="button" size="sm" variant="ghost" disabled={pdfBusy || saving} onClick={() => changeCover(draft, null)}>使用系统默认图片</Button></>}
                  <Button type="button" size="sm" variant="ghost" disabled={pdfBusy || saving} onClick={() => chooseFileCover(draft)}>提取文件首页作封面</Button>
                </div>}
              </div>
              <div className="space-y-3 rounded-lg border border-border p-4" aria-label={`${draft.title || '琴谱'}的页面顺序`}>
                <h3 className="text-sm font-medium">琴谱文件 *</h3>
                {pdf ? <div className="space-y-2 text-xs">
                  <p className="break-all">{pdf.source.name} · 已选原第 {formatScorePdfRange(pdf.selected)} 页</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => {
                    setUsePdfCover(false)
                    setPdfPreview({ draft, file: pdf.source, pages: pdf.preview })
                  }}>重新选页</Button>
                </div> : draft.pages.map((page, pageIndex) => <div key={page.id} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-xs"><span className="shrink-0 text-primary">{originalPdf ? '完整 PDF' : '第 ' + (pageIndex + 1) + ' 页'}</span><span className="min-w-0 flex-1 truncate" title={page.file?.name ?? page.uploaded?.name}>{page.file?.name ?? page.uploaded?.name}</span><Button type="button" variant="ghost" size="icon" aria-label={`第 ${pageIndex + 1} 页上移`} disabled={pageIndex === 0} onClick={() => changePages(draft.id, pages => { const next = [...pages]; [next[pageIndex - 1], next[pageIndex]] = [next[pageIndex], next[pageIndex - 1]]; return next })}><ArrowUp className="h-3.5 w-3.5" /></Button><Button type="button" variant="ghost" size="icon" aria-label={`第 ${pageIndex + 1} 页下移`} disabled={pageIndex === draft.pages.length - 1} onClick={() => changePages(draft.id, pages => { const next = [...pages]; [next[pageIndex], next[pageIndex + 1]] = [next[pageIndex + 1], next[pageIndex]]; return next })}><ArrowDown className="h-3.5 w-3.5" /></Button><Button type="button" variant="ghost" size="sm" aria-label={`移除第 ${pageIndex + 1} 页`} onClick={() => changePages(draft.id, pages => pages.filter(item => item.id !== page.id))}>移除</Button></div>)}
                {!draft.pages.length && <p className="text-xs text-muted-foreground">尚无谱页，请添加琴谱图片。</p>}
                {!draft.pdf && <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-primary"><Upload className="h-3.5 w-3.5" />追加谱页<input type="file" aria-label={`为第 ${index + 1} 份琴谱追加页面`} accept={isTeacher ? 'image/*,application/pdf,.pdf' : 'image/*'} multiple disabled={saving || pdfBusy || draft.status === 'done'} className="hidden" onChange={event => { chooseFiles(event.target.files, draft.id); event.target.value = '' }} /></label>}
              </div>
              {!embedded && properties(draft)}
              <div className="space-y-2"><Label htmlFor={`tips-${draft.id}`}>{isTeacher ? '教学要点 / 教师提醒' : '练习备注'}（选填）</Label><Textarea id={`tips-${draft.id}`} rows={2} value={draft.tips} onChange={(e) => update(draft.id, { tips: e.target.value })} placeholder={isTeacher ? '为学生留下一句练习提醒' : '记录自己的练习要点'} /></div>
              {isTeacher && <><div className="space-y-3 rounded-lg border border-border p-3"><Label>发布范围</Label>{classLoading && <p className="text-xs text-muted-foreground">正在读取已创建班级…</p>}<label className="flex items-center gap-2 text-sm"><Checkbox checked={!draft.target_classes.length} onCheckedChange={(checked) => update(draft.id, { target_classes: checked ? [] : availableClassNames.slice(0, 1) })} />全部班级</label><div className="flex flex-wrap gap-4">{[...new Set([...availableClassNames, ...draft.target_classes])].map(name => <label key={name} className="flex items-center gap-2 text-sm"><Checkbox checked={draft.target_classes.includes(name)} onCheckedChange={(checked) => update(draft.id, { target_classes: checked ? [...draft.target_classes, name] : draft.target_classes.filter(value => value !== name) })} />{name}</label>)}</div><p className="text-xs text-muted-foreground">未指定班级时，所有班级均可查看已发布琴谱。</p></div><label className="flex cursor-pointer items-center gap-2 text-sm"><Checkbox checked={draft.published} onCheckedChange={(v) => update(draft.id, { published: v === true })} />发布琴谱，学生可见</label></>}
              {draft.error && <p role="alert" className="text-sm text-destructive">{draft.error}</p>}
            </fieldset>
          )})}
        </div>
        </div>
        <div className={`flex justify-between gap-3 border-t border-border ${embedded ? 'shrink-0 flex-col-reverse px-5 py-4' : 'items-center pt-4'}`}>
          <span role="status" className="text-xs text-muted-foreground">
{(() => {
              const active = Object.values(preUpload).filter((value) => value.done < value.total)
              const preUploadLabel = active.length ? `正在预上传 ${active.reduce((sum, value) => sum + value.done, 0)} / ${active.reduce((sum, value) => sum + value.total, 0)} 页…` : null
              return batch || completed ? `${completed} / ${drafts.length} 份已保存${saveStage ? ` · ${saveStage}` : preUploadLabel ? ` · ${preUploadLabel}` : ''}` : saveStage ?? preUploadLabel ?? (drafts.some(draft => draft.pdf) ? '所选页逐页转为图片保存，练习时长与页序不变' : '同一琴谱的多张图片共用曲目属性，按页序保存')
            })()}
          </span>
          {pending.length ? <Button onClick={save} disabled={saving || pdfBusy} className="shrink-0 gap-2">{saving && <Loader2 className="h-4 w-4 animate-spin" />}{saving ? '正在保存…' : drafts.some((d) => d.status === 'error') ? `重试未成功的 ${pending.length} 份` : score ? '保存修改' : `保存 ${pending.length} 份琴谱`}</Button> : <Button onClick={close}>{completed ? '完成' : '关闭'}</Button>}
        </div>
  </>
  return embedded ? <section aria-label="琴谱编辑面板" className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card">{content}</section> : <Dialog open onOpenChange={(open) => { if (!open && !saving) close() }}><DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-3xl" showCloseButton={!saving}>{content}</DialogContent></Dialog>
}
