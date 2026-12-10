'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { MapMusician } from '@/lib/map-musician-types'
import { MusicMapViewport } from './music-map-viewport'
import { MapPortraits, PortraitList } from './map-portraits'
import { placeMapPortraits, type MapPoint, type MapSize } from './map-viewport-math'
import { westernLongitudeFraction, groupWesternMusicians, clusterMapPortraits, type PlacedMusician, type PortraitCluster, type WesternCountry, type WesternMapData, type WesternRegion } from './world-map-math'
import { westernArtworkFrames, westernPointFromArtwork, westernPointOnArtwork } from './western-artwork'
import styles from './music-world-viewport.module.css'

const regionOptions: { id: WesternRegion; label: string }[] = [
  { id: 'europe', label: '欧洲' }, { id: 'americas', label: '美洲' }, { id: 'world', label: '西方全图' },
]
const musicCountries = new Set(['GBR', 'DEU', 'FRA', 'AUT', 'POL', 'ITA', 'ESP', 'RUS', 'USA', 'CAN', 'MEX', 'BRA'])
type RegionData = Record<WesternRegion, WesternMapData>
interface Props {
  era?: string
  people: MapMusician[]
  selectedId: string | null
  onSelect: (id: string) => void
  selectingPoint?: boolean
  onSelectPoint?: (point: MapPoint) => void
}

function countryPath(country: WesternCountry, region: WesternRegion): string {
  return country.polygons.flatMap(polygon => polygon.map(ring => 'M' + ring.map(([x, y]) => {
    const point = westernPointOnArtwork({ x, y }, region)
    return point.x.toFixed(2) + ',' + point.y.toFixed(2)
  }).join('L') + 'Z')).join('')
}

function placeCountryLabels(countries: WesternCountry[], portraits: PlacedMusician[], offsets: MapPoint[], fitted: MapSize, zoom: number, selected: string | null, selectedId: string | null) {
  const width = fitted.width * zoom, height = fitted.height * zoom
  const occupied = portraits.map((point, index) => ({
    left: point.x / 100 * width + offsets[index].x - 26,
    top: point.y / 100 * height + offsets[index].y - 26,
    right: point.x / 100 * width + offsets[index].x + 26,
    bottom: point.y / 100 * height + offsets[index].y + 26,
  }))
  const activePortrait = portraits.findIndex(person => person.id === selectedId)
  if (activePortrait >= 0) {
    const person = portraits[activePortrait]
    const x = person.x / 100 * width + offsets[activePortrait].x
    const y = person.y / 100 * height + offsets[activePortrait].y
    const halfWidth = person.name.length * 6 + 10
    occupied.push({ left: x - halfWidth, right: x + halfWidth, top: y + 27, bottom: y + 49 })
  }
  const labels: { country: WesternCountry; point: MapPoint; shifted: boolean }[] = []
  const ordered = [...countries].sort((a, b) => Number(b.id === selected) - Number(a.id === selected) ||
    Number(musicCountries.has(b.id)) - Number(musicCountries.has(a.id)) || a.rank - b.rank)
  for (const country of ordered) {
    if (country.id !== selected && !musicCountries.has(country.id) &&
      ((country.context && zoom < 1.5) || (country.rank >= 5 && zoom < 1.25))) continue
    const x = country.label.x / 100 * width, y = country.label.y / 100 * height
    const halfWidth = country.name.length * 6.5 + 3
    for (const [dx, dy] of [[0, 0], [0, -17], [0, 17], [-18, 0], [18, 0], [-24, -20], [24, -20], [-24, 20], [24, 20], [0, -36], [0, 36], [-40, 0], [40, 0], [-32, -35], [32, -35]]) {
      const box = { left: x + dx - halfWidth, right: x + dx + halfWidth, top: y + dy - 8, bottom: y + dy + 8 }
      if (box.left < 1 || box.right > width - 1 || box.top < 1 || box.bottom > height - 1) continue
      if (occupied.some(other => box.left < other.right + 2 && box.right > other.left - 2 && box.top < other.bottom + 2 && box.bottom > other.top - 2)) continue
      occupied.push(box)
      labels.push({ country, point: { x: (x + dx) / width * 100, y: (y + dy) / height * 100 }, shifted: dx !== 0 || dy !== 0 })
      break
    }
  }
  return labels
}

export function WesternCountriesMap({ era, people, selectedId, onSelect, selectingPoint = false, onSelectPoint }: Props) {
  const [data, setData] = useState<RegionData | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [cluster, setCluster] = useState<PortraitCluster | null>(null)
  const [region, setRegion] = useState<WesternRegion>('world')
  const [viewReset, setViewReset] = useState(0)
  const lastSelection = useRef(selectedId)
  const [countryId, setCountryId] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/maps/western-countries.json', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('地图读取失败')
        return response.json() as Promise<{ regions: RegionData }>
      })
      .then(result => { if (!controller.signal.aborted) setData(result.regions) })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
    return () => controller.abort()
  }, [attempt])
  const map = data?.[region]
  const groups = useMemo(() => data && {
    europe: groupWesternMusicians(people, 'europe', data.europe),
    americas: groupWesternMusicians(people, 'americas', data.americas),
    world: groupWesternMusicians(people, 'world', data.world),
  }, [data, people])
  const frame = westernArtworkFrames[region]
  const displayMap = useMemo(() => map && {
    ...frame,
    countries: map.countries.map(country => ({ ...country, label: westernPointOnArtwork(country.label, region), path: countryPath(country, region) })),
  }, [map, region, frame])
  const displayGroup = useMemo(() => groups && {
    ...groups[region],
    portraits: groups[region].portraits.map(person => ({ ...person, ...westernPointOnArtwork(person, region) })),
  }, [groups, region])
  const selectedCountry = map?.countries.find(country => country.id === countryId)
  const selectCountry = (id: string) => { setCluster(null); setCountryId(current => current === id ? null : id) }
  useEffect(() => {
    if (!groups || lastSelection.current === selectedId) return
    setCluster(null)
    lastSelection.current = selectedId
    if (!selectedId || selectingPoint) return
    // Restore the full frame if a directory choice was outside a prior pan/zoom.
    setViewReset(version => version + 1)
    const frames: WesternRegion[] = region === 'world' ? ['europe', 'americas', 'world'] : [region, 'europe', 'americas', 'world']
    const target = frames.find(frame => groups[frame].portraits.some(person => person.id === selectedId)) ??
      frames.find(frame => [...groups[frame].byCountry.values()].some(members => members.some(person => person.id === selectedId)))
    if (target && target !== region) { setRegion(target); setCountryId(null) }
    else if (countryId && !groups[region].byCountry.get(countryId)?.some(person => person.id === selectedId)) setCountryId(null)
  }, [selectedId, region, countryId, groups, selectingPoint])

  function selectMapMember(person: string) {
    lastSelection.current = person
    onSelect(person)
  }
  function selectCountryMember(country: string, person: string) {
    setCluster(null)
    setCountryId(country)
    selectMapMember(person)
  }

  if (!map || !groups || !displayGroup || !displayMap) return <div className="grid h-[360px] place-items-center text-sm text-muted-foreground sm:h-[480px] lg:h-full">
    {loadError ? <div className="space-y-3 text-center" role="alert"><p>国家地图加载失败</p><Button variant="outline" size="sm" onClick={() => { setLoadError(false); setAttempt(value => value + 1) }}>重试</Button></div> : <p role="status">正在加载国家地图…</p>}
  </div>
  const { byCountry } = groups[region]
  const countryPeople = selectedCountry ? byCountry.get(selectedCountry.id) ?? [] : []
  const locatedIds = new Set(groups.world.portraits.map(person => person.id))
  for (const members of groups.world.byCountry.values()) for (const person of members) locatedIds.add(person.id)
  const unplaced = people.filter(person => !locatedIds.has(person.id))
  const unplacedSelection = unplaced.find(person => person.id === selectedId)

  return <MusicMapViewport key={region + ':' + viewReset} title="西方音乐地图" era={era} imageSize={frame}
    selectingPoint={selectingPoint} onSelectPoint={point => {
      const stored = westernPointFromArtwork(point, region)
      if (stored) onSelectPoint?.({ x: stored.x * westernLongitudeFraction, y: stored.y })
    }}
    tools={<div className="flex flex-wrap items-center gap-1" aria-label="西方地图区域">
      {regionOptions.map(option => <Button key={option.id} variant={option.id === region ? 'default' : 'ghost'} size="sm"
        aria-pressed={option.id === region} onClick={() => { setCluster(null); setRegion(option.id); setCountryId(null) }}>{option.label}
        {!selectingPoint && option.id !== 'world' && <span className="text-xs opacity-80">{groups[option.id].count}</span>}
      </Button>)}
      {!selectingPoint && <Select value={countryId ?? 'all'} onValueChange={value => { setCluster(null); setCountryId(value === 'all' ? null : value) }}>
        <SelectTrigger aria-label="选择国家" size="sm" className="min-w-24"><SelectValue placeholder="选择国家" /></SelectTrigger>
        <SelectContent><SelectItem value="all">全部国家</SelectItem>{[...map.countries].sort((a, b) => Number(byCountry.has(b.id)) - Number(byCountry.has(a.id)) || a.name.localeCompare(b.name, 'zh-CN')).map(country => <SelectItem key={country.id} value={country.id}>{country.name}{byCountry.has(country.id) && ` · ${byCountry.get(country.id)!.length} 位`}</SelectItem>)}</SelectContent>
      </Select>}
    </div>}
    attribution={<div className="w-full space-y-2">
      {unplaced.length > 0 && !selectingPoint && <div className="flex max-h-24 flex-wrap items-center gap-1.5 overflow-y-auto rounded-md bg-muted/60 px-2 py-1.5" aria-label="图内暂无点位的人物">
        <span className="mr-1">图内待定位 · {unplaced.length} 位</span>
        {unplaced.map(person => <button type="button" key={person.id} data-unplaced-musician={person.id} aria-pressed={person.id === selectedId}
          aria-label={`查看${person.name}（图内待定位）`} title={person.name + ' · ' + person.region} onClick={() => selectMapMember(person.id)}
          className="rounded-full border border-primary/30 aria-pressed:ring-2 aria-pressed:ring-primary">
          <Avatar className="size-7"><AvatarImage src={person.avatar || undefined} alt="" className="object-cover" /><AvatarFallback>{person.name.slice(0, 1)}</AvatarFallback></Avatar>
        </button>)}
        {unplacedSelection && <span className="basis-full">{unplacedSelection.name} · {unplacedSelection.region}</span>}
      </div>}
      {cluster && !selectingPoint && <PortraitList group={cluster} onClose={() => setCluster(null)} onSelect={selectMapMember} />}
      {selectedCountry && !selectingPoint && <div className="rounded-lg border border-primary/25 bg-primary/5 p-2.5" aria-label={selectedCountry.name + '音乐家'}>
        <div className="flex items-center justify-between gap-2"><p className="font-medium text-foreground">{selectedCountry.name} · 本时期 {countryPeople.length} 位音乐家</p><Button variant="ghost" size="sm" onClick={() => setCountryId(null)}>关闭</Button></div>
        {countryPeople.length ? <div className="mt-1 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">{countryPeople.map(person => <Button type="button" variant="outline" size="sm" key={person.id} aria-pressed={person.id === selectedId} onClick={() => selectCountryMember(selectedCountry.id, person.id)}>
          <Avatar className="size-6"><AvatarImage src={person.avatar || undefined} alt="" className="object-cover" /><AvatarFallback className="text-[10px]">{person.name.slice(0, 1)}</AvatarFallback></Avatar>{person.name}
        </Button>)}</div> :
          <p className="mt-1">此国家在本时期暂无收录人物。</p>}
      </div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{selectingPoint ? '点选西方音乐史地理范围内的位置' : '头像标示出生地或教师修正地点。点击数字可查看该处全部人物。'}</span>
        {!selectingPoint && people.some(person => person.origin === 'custom' && !person.map_revision) && <span>旧图教师点位为近似位置</span>}
        <a href="https://www.naturalearthdata.com/downloads/50m-cultural-vectors/" target="_blank" rel="noreferrer" className="ml-auto text-primary hover:underline">国家定位数据 · Natural Earth 1:50m</a>
      </div>
    </div>}
    renderBase={(fitted, zoom) => {
      // At full-world scale Europe occupies a small part of the artwork.
      const portraitZoom = region === 'world' ? Math.max(1.65, zoom) : zoom
      const markers = selectingPoint ? [] : clusterMapPortraits(displayGroup.portraits, selectedId, fitted, portraitZoom, displayGroup.pointCountries)
      const offsets = placeMapPortraits(markers, fitted, portraitZoom, true)
      const labelOffsets = portraitZoom === zoom ? offsets : offsets.map(({ x, y }) => ({ x: x * zoom / portraitZoom, y: y * zoom / portraitZoom }))
      const labels = placeCountryLabels(displayMap.countries, markers, labelOffsets, fitted, zoom, countryId, selectedId)
      return <><div className={styles.countryMap}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/maps/world-gold.png" alt="西方音乐史地图插画" draggable={false} className="pointer-events-none absolute max-w-none" style={{
          left: -frame.x / frame.width * 100 + '%', top: -frame.y / frame.height * 100 + '%',
          width: westernArtworkFrames.world.width / frame.width * 100 + '%', height: westernArtworkFrames.world.height / frame.height * 100 + '%',
        }} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-label="西方国家边界">
          {displayMap.countries.map(country => <path key={country.id} d={country.path} fillRule="evenodd"
            className={selectingPoint ? 'fill-transparent' : 'cursor-pointer fill-transparent outline-none hover:fill-primary/15 aria-pressed:fill-primary/20 focus-visible:fill-primary/25'}
            data-map-country={country.id} data-selected={countryId === country.id}
            role={selectingPoint ? undefined : 'button'} tabIndex={selectingPoint ? undefined : 0} aria-label={country.name}
            aria-pressed={selectingPoint ? undefined : countryId === country.id}
            onClick={() => { if (!selectingPoint) selectCountry(country.id) }}
            onKeyDown={event => { if (!selectingPoint && (event.key === ' ' || event.key === 'Enter')) { event.preventDefault(); selectCountry(country.id) } }}>
            <title>{country.name}{byCountry.has(country.id) && ` · ${byCountry.get(country.id)!.length} 位音乐家`}</title>
          </path>)}
          {labels.filter(label => label.shifted).map(({ country, point }) => <line key={country.id} x1={country.label.x} y1={country.label.y} x2={point.x} y2={point.y} vectorEffect="non-scaling-stroke" className={styles.labelLine} />)}
        </svg>
        {labels.map(({ country, point }) => <span key={country.id} className={styles.countryLabel} data-map-country={selectingPoint ? undefined : country.id}
          data-selected={country.id === countryId} aria-hidden="true" style={{ left: point.x + '%', top: point.y + '%', transform: 'translate(-50%, -50%) scale(' + 1 / zoom + ')' }}
          onClick={() => { if (!selectingPoint) selectCountry(country.id) }}>{country.name}</span>)}
      </div>
        {!selectingPoint && <MapPortraits people={markers} offsets={offsets} fitted={fitted} zoom={portraitZoom} selectedId={selectedId} disabled={false}
          onSelect={selectMapMember} onOpenCluster={group => { setCountryId(null); setCluster(group) }} />}
      </>
    }}>
    {null}
  </MusicMapViewport>
}
