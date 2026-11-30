'use client'

import { useState } from 'react'
import { Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { Score } from '@/lib/teaching-types'
import { getScorePages } from '@/lib/score-pages'
import { Button } from '@/components/ui/button'
import { downloadScore } from './score-download'

export function ScoreDownloadButton({ score, pageIndex, compact = false }: { score: Score; pageIndex?: number; compact?: boolean }) {
  const [busy, setBusy] = useState(false)
  const label = pageIndex === undefined ? '下载完整 PDF' : '下载当前谱页'
  return <Button variant={compact ? 'ghost' : pageIndex === undefined ? 'default' : 'outline'} size={compact ? 'icon' : 'sm'} disabled={busy || !getScorePages(score).length} aria-label={`${label}：${score.title}`} title={pageIndex === undefined ? '已有 PDF 下载原文件，图片按保存页序合成 PDF' : '下载当前谱页原文件'} onClick={async () => {
    setBusy(true)
    try { await downloadScore(score.id, pageIndex === undefined ? { format: 'pdf' } : { format: 'page', pageIndex }) }
    catch (error: unknown) { toast.error(error instanceof Error ? error.message : '琴谱下载失败，请重试') }
    finally { setBusy(false) }
  }}>
    {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}{!compact && (busy ? '准备下载…' : label)}
  </Button>
}
