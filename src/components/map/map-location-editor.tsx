'use client'

import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { MapMusician } from '@/lib/map-musician-types'
import type { MapPoint } from './map-viewport-math'

export function MapLocationEditor({ musician, point, classId, className, onCancel, onSaved }: {
  musician: MapMusician; point: MapPoint; classId: string; className: string; onCancel: () => void; onSaved: () => void
}) {
  const [label, setLabel] = useState(musician.correctedLocation ?? musician.locationLabel ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/map-musicians/' + encodeURIComponent(musician.id) + '/location', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...point, class_id: classId, label }),
      })
      if (!response.ok) throw new Error((await response.json()).error || '保存失败，请重试')
      onSaved()
    } catch (failure) { setError(failure instanceof Error ? failure.message : '保存失败，请重试') }
    finally { setBusy(false) }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onCancel() }}><DialogContent>
    <DialogHeader><DialogTitle>修正{musician.name}的位置</DialogTitle><DialogDescription>此次修改只应用于「{className}」地图。</DialogDescription></DialogHeader>
    <form onSubmit={submit} className="space-y-4">
      <label className="grid gap-2 text-sm">新位置名称<Input required maxLength={160} value={label} onChange={event => setLabel(event.target.value)} /></label>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" disabled={busy || !label.trim()}>{busy ? '保存中…' : '保存本班位置'}</Button>
    </form>
  </DialogContent></Dialog>
}
