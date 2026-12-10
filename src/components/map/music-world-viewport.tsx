'use client'

import { useEffect, useRef, useState } from 'react'
import { chinaMapPoint } from '@/lib/china-map'
import { CHINA_MAP_REVISION, type MapKind, type MapMusician } from '@/lib/map-musician-types'
import { CHINA_ARTWORK_SIZE, chinaArtworkPoint } from './china-artwork-map'
import { MusicMapViewport } from './music-map-viewport'
import { MapPortraits, PortraitList } from './map-portraits'
import { WesternCountriesMap } from './western-countries-map'
import { hasMapPosition, clusterMapPortraits, type PortraitCluster } from './world-map-math'
import type { MapPoint } from './map-viewport-math'
import styles from './music-world-viewport.module.css'

interface Props {
  mapKind: MapKind
  era?: string
  people: MapMusician[]
  selectedId: string | null
  onSelect: (id: string) => void
  selectingPoint?: boolean
  onSelectPoint?: (point: MapPoint) => void
}

const provinceAccents = [
  { label: '新疆', ...chinaMapPoint(85, 40.5), note: '♫' },
  { label: '四川', ...chinaMapPoint(102.5, 30.3), note: '♪' },
  { label: '云南', ...chinaMapPoint(100.5, 25), note: '♩' },
  { label: '陕西', ...chinaMapPoint(108.6, 35.8), note: '♬' },
  { label: '广西', ...chinaMapPoint(108.5, 23.6), note: '♫' },
].map(province => ({ ...province, ...chinaArtworkPoint(province, 'stored') }))

export function MusicWorldViewport({ mapKind, era, people, selectedId, onSelect, selectingPoint, onSelectPoint }: Props) {
  const previousMap = useRef(mapKind)
  const [turning, setTurning] = useState(false)
  const [cluster, setCluster] = useState<PortraitCluster | null>(null)
  const china = mapKind === 'china'
  const portraits = people.filter(hasMapPosition).filter(person => person.map_revision === CHINA_MAP_REVISION)
    .map(person => ({ ...person, ...chinaArtworkPoint(person, 'stored') }))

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
    {china ? <MusicMapViewport key={mapKind} title="中国音乐地图" era={era} src="/maps/china-gold.png" imageSize={CHINA_ARTWORK_SIZE}
      selectingPoint={selectingPoint} onSelectPoint={point => onSelectPoint?.(chinaArtworkPoint(point, 'artwork'))}
      attribution={<>{cluster && !selectingPoint && <PortraitList group={cluster} onClose={() => setCluster(null)} onSelect={onSelect} />}<span>{selectingPoint ? '点选地图保存音乐家位置' : '中国省界示意 · 人物位置为近似位置'}</span></>}
      renderOverlay={(fitted, zoom) => !selectingPoint && <MapPortraits people={clusterMapPortraits(portraits, selectedId, fitted, zoom)} onOpenCluster={setCluster} fitted={fitted} zoom={zoom} selectedId={selectedId} disabled={false} onSelect={onSelect} />}>
      {!selectingPoint && provinceAccents.map(province => <span key={province.label} aria-hidden="true" className={styles.province} style={{ left: province.x + '%', top: province.y + '%' }}>
        <b>{province.note}</b>{province.label}
      </span>)}
    </MusicMapViewport> : <WesternCountriesMap key={era} era={era} people={people} selectedId={selectedId} onSelect={onSelect} selectingPoint={selectingPoint} onSelectPoint={onSelectPoint} />}
    {turning && <div key={mapKind} role="status" className={styles.transfer}>
      <div className={styles.globe} aria-hidden="true"><span className={styles.land} data-to={mapKind} /></div>
      <span className="text-sm font-medium text-primary">正在转向{china ? '中国' : '西方'}</span>
    </div>}
  </div>
}
