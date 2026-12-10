import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import type { PortraitCluster, PortraitMarker } from './world-map-math'
import { cn } from '@/lib/utils'
import { placeMapPortraits, type MapPoint, type MapSize } from './map-viewport-math'
import styles from './music-world-viewport.module.css'

interface Props {
  people: PortraitMarker[]
  fitted: MapSize
  zoom: number
  selectedId: string | null
  disabled: boolean
  onSelect: (id: string) => void
  onOpenCluster?: (cluster: PortraitCluster) => void
  offsets?: MapPoint[]
}

export function MapPortraits({ people, fitted, zoom, selectedId, disabled, onSelect, onOpenCluster, offsets = placeMapPortraits(people, fitted, zoom) }: Props) {
  return people.map((person, index) => {
    const { x, y } = offsets[index]
    const selected = person.id === selectedId
    const group = person.cluster
    const label = group ? `${group.name} · ${group.members.length}位（${person.name}）` : `选择${person.name}`
    return (
      <div key={group ? 'group:' + group.id : person.id} className={cn('absolute origin-top-left focus-within:z-30 hover:z-30', selected ? 'z-20' : 'z-10')}
        style={{ left: `${person.x}%`, top: `${person.y}%`, transform: `scale(${1 / zoom})` }}>
        {(x !== 0 || y !== 0) && <svg aria-hidden="true" width="1" height="1" className="pointer-events-none absolute overflow-visible text-primary">
          <line x1="0" y1="0" x2={x} y2={y} stroke="currentColor" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="3" fill="currentColor" className="stroke-background" />
        </svg>}
        <button type="button" disabled={disabled} aria-label={label} aria-pressed={selected} title={label}
          data-portrait-cluster={group?.id} data-portrait-musician={person.id}
          onClick={() => group && onOpenCluster ? onOpenCluster(group) : onSelect(person.id)} style={{ left: x, top: y }}
          className="group absolute -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Avatar className={cn(styles.portrait, 'size-11 border border-primary bg-card shadow-md shadow-background/70', group && 'size-9 border-2', selected && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}>
            {person.avatar && <AvatarImage src={person.avatar} alt="" draggable={false} className="object-cover" />}
            <AvatarFallback className="bg-card font-serif text-sm text-primary">{person.name.slice(0, 1)}</AvatarFallback>
          </Avatar>
          {group && <span aria-hidden="true" className="absolute -right-1.5 -bottom-1 min-w-4 rounded-full border border-card bg-primary px-1 text-center text-[10px] leading-4 font-bold text-primary-foreground">{group.members.length}</span>}
          <span aria-hidden="true" className={cn('pointer-events-none absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-border bg-card px-2 py-0.5 text-xs font-medium text-foreground shadow-sm', !selected && 'hidden group-hover:block group-focus-visible:block')}>
            {group ? `${group.name} · ${person.name}` : person.name}
          </span>
        </button>
      </div>
    )
  })
}

export function PortraitList({ group, onClose, onSelect }: { group: PortraitCluster; onClose: () => void; onSelect: (id: string) => void }) {
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent aria-describedby={undefined}>
      <DialogHeader><DialogTitle>{group.name} · {group.members.length} 位音乐家</DialogTitle></DialogHeader>
      <div className="flex max-h-[55dvh] flex-wrap gap-2 overflow-y-auto" aria-label="此处全部音乐家">
        {group.members.map(person => <Button key={person.id} type="button" variant="outline" size="sm" onClick={() => { onClose(); onSelect(person.id) }}>{person.name}</Button>)}
      </div>
    </DialogContent>
  </Dialog>
}
