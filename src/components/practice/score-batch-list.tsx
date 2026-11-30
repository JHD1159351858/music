'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { Score } from '@/lib/teaching-types'

const pageSize = 12
const statusLabels = { pending: '待保存', saving: '保存中', done: '已保存', error: '待处理' }
interface Item { id: string; title: string; status: keyof typeof statusLabels }

export function ScoreBatchList({ drafts, index, onSelect, onFill, saving }: {
  drafts: readonly Item[]
  index: number
  onSelect: (index: number) => void
  onFill: (composer: string, category: Score['category'] | '') => void
  saving: boolean
}) {
  const [composer, setComposer] = useState('')
  const [category, setCategory] = useState<Score['category'] | ''>('')
  const start = Math.floor(index / pageSize) * pageSize
  const hasPending = drafts.some(draft => draft.status !== 'done')
  const failed = drafts.findIndex(draft => draft.status === 'error')
  return <section className="space-y-3 rounded-lg border border-border p-3" aria-label="批量琴谱队列">
    {hasPending && <fieldset disabled={saving} className="flex flex-wrap items-end gap-2">
      <div className="min-w-32 flex-1 space-y-1"><Label htmlFor="score-batch-composer">共同作曲家</Label><Input id="score-batch-composer" value={composer} maxLength={200} onChange={event => setComposer(event.target.value)} /></div>
      <div className="min-w-28 space-y-1"><Label htmlFor="score-batch-category">共同分类</Label>
        <Select value={category} onValueChange={(value: Score['category']) => setCategory(value)}><SelectTrigger id="score-batch-category"><SelectValue placeholder="选择分类" /></SelectTrigger><SelectContent><SelectItem value="domestic">国内</SelectItem><SelectItem value="foreign">国外</SelectItem></SelectContent></Select>
      </div>
      <Button type="button" variant="outline" disabled={saving || (!composer.trim() && !category)} onClick={() => onFill(composer.trim(), category)}>批量填入空白项</Button>
    </fieldset>}
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span>上传队列 · 共 {drafts.length} 首</span>
      <div className="flex items-center gap-2">
        {failed >= 0 && <Button type="button" size="sm" variant="ghost" onClick={() => onSelect(failed)}>查看待处理项</Button>}
        <Button type="button" size="sm" variant="outline" disabled={start === 0} onClick={() => onSelect(start - pageSize)}>上一页</Button>
        <span className="text-xs text-muted-foreground">{start / pageSize + 1} / {Math.ceil(drafts.length / pageSize)}</span>
        <Button type="button" size="sm" variant="outline" disabled={start + pageSize >= drafts.length} onClick={() => onSelect(start + pageSize)}>下一页</Button>
      </div>
    </div>
    <ol start={start + 1} className="grid gap-1 sm:grid-cols-2">
      {drafts.slice(start, start + pageSize).map((draft, offset) => <li key={draft.id} className="min-w-0">
        <button type="button" aria-pressed={index === start + offset} onClick={() => onSelect(start + offset)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted aria-pressed:bg-accent">
          <span className="shrink-0 text-muted-foreground">{start + offset + 1}.</span><span className="flex-1 truncate">{draft.title || '未命名琴谱'}</span>
          <span className={draft.status === 'error' ? 'text-destructive' : 'text-muted-foreground'}>{statusLabels[draft.status]}</span>
        </button>
      </li>)}
    </ol>
  </section>
}
