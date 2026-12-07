'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, ChevronDown, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ALMANAC_TITLE, type Composer } from '@/lib/composers'

function searchText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

export function WesternMusicianDirectory({ people, era, selectedId, onSelect }: {
  people: Composer[]
  era: string
  selectedId: string | null
  onSelect: (person: Composer) => void
}) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [firstRowCount, setFirstRowCount] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const term = searchText(query.trim())
  const matches = people.filter(person => {
    if (!term) return person.era === era
    const row = person.almanac
    return searchText([person.name, row?.name, row?.originalName, row?.period, row?.country, row?.role, row?.school, row?.works, person.works].join(' ')).includes(term)
  })
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const measure = () => {
      const buttons = Array.from(list.children) as HTMLElement[]
      const nextRow = buttons.findIndex(button => button.offsetTop !== buttons[0].offsetTop)
      setFirstRowCount(nextRow < 0 ? buttons.length : nextRow)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    return () => observer.disconnect()
  }, [term, era, people])
  return <section aria-label="西方音乐家名录" className="space-y-3 rounded-xl border border-border bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <BookOpen aria-hidden className="size-4 text-primary" />
        <h2 className="font-serif text-base font-semibold">西方音乐家名录</h2>
        <span role="status" className="text-xs text-muted-foreground">{term ? '匹配' : '本期'} {matches.length} 位 · 共 {people.length} 位</span>
      </div>
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <label className="relative min-w-0 flex-1 sm:w-72"><Search aria-hidden className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
          <Input type="search" aria-label="搜索西方音乐家" placeholder="跨时期搜索姓名、作品或流派" value={query} onChange={event => { setQuery(event.target.value); setExpanded(false) }} className="pl-9" />
        </label>
        {firstRowCount > 0 && firstRowCount < matches.length && <Button type="button" variant="outline" size="sm" aria-expanded={expanded} aria-controls="western-musician-list" onClick={() => setExpanded(!expanded)}>
          {expanded ? '收起' : '显示更多'}<ChevronDown aria-hidden className={expanded ? 'rotate-180' : ''} />
        </Button>}
      </div>
    </div>
    {matches.length ? <div id="western-musician-list" ref={listRef} className={`relative flex flex-wrap gap-2 p-1 ${expanded ? '' : 'max-h-10 overflow-clip'}`} aria-label="音乐家名单">
      {matches.map((person, index) => <Button key={person.id} type="button" size="sm" variant={selectedId === person.id ? 'default' : 'outline'} aria-pressed={selectedId === person.id}
        className={!expanded && index >= firstRowCount ? 'invisible' : undefined}
        onClick={() => { onSelect(person); document.getElementById('music-history-profile')?.focus() }}>
        {person.name}
      </Button>)}
    </div> : <p className="py-2 text-sm text-muted-foreground">{term ? '没有找到匹配的音乐家。' : '本时期暂无收录人物。'}</p>}
  </section>
}

export function AlmanacDetails({ person }: { person: Composer }) {
  const row = person.almanac
  if (!row) return null
  return <div className="space-y-4 text-sm leading-relaxed">
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {[
        ['中文全名', person.name !== row.name ? row.name : null], ['原文名', row.originalName],
        ['时期', row.period], ['国别／地区', row.country], ['身份', row.role], ['流派／乐派', row.school], ['年表重要度', row.importance],
      ].map(([label, value]) => value ? <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div> : null)}
    </dl>
    {row.works && <div><h3 className="mb-1 text-xs font-medium text-primary">年表代表作</h3><p className="break-words">{row.works}</p></div>}
    {row.notes && <div><h3 className="mb-1 text-xs font-medium text-primary">年表备注</h3><p className="break-words">{row.notes}</p></div>}
    {!person.avatar && <p className="text-xs leading-relaxed text-muted-foreground">肖像待补，地图以姓名首字标记。{' '}
      <a className="text-primary hover:underline" href={'https://www.google.com/search?udm=2&q=' + encodeURIComponent(row.originalName + ' ' + row.role + ' portrait')} target="_blank" rel="noreferrer">在 Google 图片中查找</a>
    </p>}
    {person.portrait && <p className="break-words text-xs leading-relaxed text-muted-foreground">
      <a className="text-primary hover:underline" href={person.portrait.source} target="_blank" rel="noreferrer">肖像原图</a>
      {'（头像已裁切） · '}{person.portrait.credit}{' · '}
      {person.portrait.licenseUrl ? <a className="text-primary hover:underline" href={person.portrait.licenseUrl} target="_blank" rel="noreferrer">{person.portrait.license}</a> : person.portrait.license}
      {person.portrait.note && <span className="mt-1 block">{person.portrait.note}</span>}
    </p>}
    <p className="text-xs leading-relaxed text-muted-foreground">来源：《{ALMANAC_TITLE}》 · 总表第 {row.number} 号</p>
  </div>
}
