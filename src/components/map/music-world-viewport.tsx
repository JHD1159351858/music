'use client'

import { useEffect, useRef, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { CHINA_MAP_REVISION, type MapKind, type MapMusician } from '@/lib/map-musician-types'
import { MusicMapViewport } from './music-map-viewport'
import { MapPortraits } from './map-portraits'
import { westernMapPoint } from './world-map-math'
import styles from './music-world-viewport.module.css'

interface Props {
  mapKind: MapKind
  era?: string
  people: MapMusician[]
  selectedId: string | null
  onSelect: (id: string) => void
}

const standardChina = '/maps/china-standard-gs2023-2767.png'
const naturalEarth = 'https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/'
const provinceAccents = [
  { label: '新疆', x: 23, y: 34, note: '♫' },
  { label: '四川', x: 44, y: 64, note: '♪' },
  { label: '云南', x: 41, y: 82, note: '♩' },
  { label: '陕西', x: 55, y: 54, note: '♬' },
  { label: '广西', x: 54, y: 83, note: '♫' },
]

export function MusicWorldViewport({ mapKind, era, people, selectedId, onSelect }: Props) {
  const previousMap = useRef(mapKind)
  const [turning, setTurning] = useState(false)
  const china = mapKind === 'china'
  const portraits = china
    ? people.filter(person => person.map_revision === CHINA_MAP_REVISION)
    : people.map(person => ({ ...person, ...westernMapPoint(person) }))

  useEffect(() => {
    if (previousMap.current === mapKind) return
    previousMap.current = mapKind
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) { setTurning(false); return }
    setTurning(true)
    const stop = () => setTurning(false)
    const timer = window.setTimeout(stop, 1050)
    motion.addEventListener('change', stop)
    return () => { clearTimeout(timer); motion.removeEventListener('change', stop) }
  }, [mapKind])

  return <div className="relative h-full min-w-0" aria-label="世界音乐地图">
    <MusicMapViewport key={mapKind} src={china ? standardChina : '/maps/western-land.webp'}
      title={china ? '中国标准地图' : '西方音乐地图'} era={era}
      imageSize={china ? { width: 1256, height: 885 } : { width: 1410, height: 660 }}
      landMask={!china}
      attribution={china ? <>
        <a href="https://www.mnr.gov.cn/sj/sjfw/ch/" target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">自然资源部标准地图</a>
        <span>审图号 GS(2023)2767号</span>
        <a href={standardChina} target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-primary hover:underline">查看完整原图<ExternalLink className="size-3" /></a>
      </> : <>
        <span>出生地标至城市。教师在旧图选定的地点为近似位置。</span>
        <a href={naturalEarth} target="_blank" rel="noreferrer" className="ml-auto text-primary hover:underline">海岸线来源 · Natural Earth</a>
      </>}
      renderOverlay={(fitted, zoom) => <MapPortraits people={portraits} fitted={fitted} zoom={zoom} selectedId={selectedId} disabled={false} onSelect={onSelect} />}>
      {china && provinceAccents.map(province => <span key={province.label} aria-hidden="true" className={styles.province} style={{ left: province.x + '%', top: province.y + '%' }}>
        <b>{province.note}</b>{province.label}
      </span>)}
    </MusicMapViewport>
    {turning && <div key={mapKind} role="status" className={styles.transfer}>
      <div className={styles.globe} aria-hidden="true"><span className={styles.land} data-to={mapKind} /></div>
      <span className="text-sm font-medium text-primary">正在转向{china ? '中国' : '西方'}</span>
    </div>}
  </div>
}
