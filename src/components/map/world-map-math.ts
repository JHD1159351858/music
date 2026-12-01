import { WESTERN_MAP_REVISION, type MapMusician } from '@/lib/map-musician-types'
import type { MapPoint, MapSize } from './map-viewport-math'

export type WesternRegion = 'europe' | 'americas' | 'world'
export interface WesternCountry {
  id: string
  name: string
  polygons: number[][][][]
  label: MapPoint
  rank: number
  color?: number
  context?: boolean
}
export interface WesternMapData extends MapSize { countries: WesternCountry[] }

// Bounds must match the Natural Earth clipping and projection in the asset generator.
const bounds = {
  europe: { west: -26, east: 62, south: 29, north: 72 },
  americas: { west: -180, east: -25, south: -60, north: 84 },
  world: { west: -180, east: 62, south: -60, north: 84 },
}

function project(lon: number, lat: number, region: WesternRegion): MapPoint {
  const { west, east, south, north } = bounds[region]
  return { x: (lon - west) / (east - west) * 100, y: (north - lat) / (north - south) * 100 }
}

function unproject(point: MapPoint, region: WesternRegion) {
  const { west, east, south, north } = bounds[region]
  return { lon: west + point.x / 100 * (east - west), lat: north - point.y / 100 * (north - south) }
}

export function westernRegionPointToWorld(point: MapPoint, region: WesternRegion): MapPoint {
  const { lon, lat } = unproject(point, region)
  return project(lon, lat, 'world')
}

export function westernMapPoint(person: MapMusician, region: WesternRegion = 'world'): MapPoint {
  if (person.map_revision === WESTERN_MAP_REVISION) {
    const { lon, lat } = unproject(person, 'world')
    return project(lon, lat, region)
  }
  // Older custom records store approximate image percentages on the Europe illustration.
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const lon = person.longitude ?? (-25 + clamp((person.x - 14) / 75) * 85)
  const lat = person.latitude ?? (72 - clamp(person.y / 100) * 42)
  return project(lon, lat, region)
}

export function westernRegionContains(person: MapMusician, region: WesternRegion): boolean {
  const { x, y } = westernMapPoint(person, region)
  return x >= 0 && x <= 100 && y >= 0 && y <= 100
}

function ringContainsPoint(ring: number[][], { x, y }: MapPoint): boolean {
  let inside = false
  for (let i = 0, previous = ring.length - 1; i < ring.length; previous = i++) {
    const [ax, ay] = ring[i]
    const [bx, by] = ring[previous]
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export function countryContainsPoint(country: WesternCountry, point: MapPoint): boolean {
  return country.polygons.some(([outer, ...holes]) =>
    outer && ringContainsPoint(outer, point) && !holes.some(hole => ringContainsPoint(hole, point)))
}
