'use client'

import { useState } from 'react'
import { FolderPlus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { errorMessage, jsonBody, teachingApi } from '@/components/teaching/api'
import type { Score } from '@/lib/teaching-types'

export const allFolders = '*'
const selectStyle = 'h-9 max-w-full rounded-md border border-input bg-background px-2 text-sm text-foreground'

interface FolderOption { value: string; label: string }
function folderValue(owner: string | null, name: string) { return JSON.stringify([owner, name]) }

export function folderOptions(scores: Score[], owner: string | undefined, names: string[]) {
  const choices = new Map<string, { name: string; owner: string | null; example?: string }>()
  if (owner) for (const name of names) choices.set(folderValue(owner, name), { owner, name })
  for (const score of scores) {
    if (!score.folder_name) continue
    const value = folderValue(score.owner_id, score.folder_name)
    if (!choices.has(value)) choices.set(value, { name: score.folder_name, owner: score.owner_id, example: score.title })
  }
  const nameCounts = new Map<string, number>()
  for (const { name } of choices.values()) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1)
  return [...choices].map(([value, { name, owner: id, example }]) => ({
    value, label: nameCounts.get(name) === 1 ? name : `${name}（${owner === id ? '我的' : '含《' + example + '》'}）`,
  })).sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
}

export function ScoreFolders({ options, value, onChange, onCreate }: { options: FolderOption[]; value: string; onChange: (value: string) => void; onCreate?: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  async function create() {
    if (!draft?.trim() || saving) return
    setSaving(true)
    try {
      const { name } = await teachingApi<{ name: string }>('/api/score-folders', { method: 'POST', ...jsonBody({ name: draft.trim() }) })
      onCreate?.(name)
      setDraft(null)
      toast.success('文件夹已就绪')
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setSaving(false) }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <select aria-label="按琴谱文件夹筛选" className={selectStyle} value={value} onChange={event => onChange(event.target.value)}>
      <option value={allFolders}>全部文件夹</option><option value="">未归档</option>
      {options.map(folder => <option key={folder.value} value={folder.value}>{folder.label}</option>)}
    </select>
    {onCreate && (draft === null ? <Button size="sm" variant="outline" onClick={() => setDraft('')}><FolderPlus className="size-4" />新建文件夹</Button> :
      <form className="flex items-center gap-1" onSubmit={event => { event.preventDefault(); void create() }}>
        <Input autoFocus aria-label="新文件夹名称" placeholder="文件夹名称" maxLength={80} value={draft} onChange={event => setDraft(event.target.value)} className="w-36" />
        <Button size="sm" disabled={!draft.trim() || saving}>创建</Button><Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setDraft(null)}>取消</Button>
      </form>)}
  </div>
}

export function inFolder(score: Score, filter: string) {
  return filter === allFolders || filter === (score.folder_name ? folderValue(score.owner_id, score.folder_name) : '')
}

export function MoveScore({ score, names, onMove }: { score: Score; names: string[]; onMove: (id: string, name: string | null) => void }) {
  const [saving, setSaving] = useState(false)
  async function move(name: string) {
    setSaving(true)
    try {
      await teachingApi('/api/score-folders', { method: 'PATCH', ...jsonBody({ score_id: score.id, name: name || null }) })
      onMove(score.id, name || null)
    } catch (error) { toast.error(errorMessage(error)) }
    finally { setSaving(false) }
  }
  return <select aria-label={`将《${score.title}》移到文件夹`} value={score.folder_name ?? ''} disabled={saving} className={selectStyle} onChange={event => void move(event.target.value)}>
    <option value="">未归档</option>{names.map(name => <option key={name}>{name}</option>)}
  </select>
}
