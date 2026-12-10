import { WESTERN_FULL_MAP_REVISION, WESTERN_MAP_REVISION, type MapMusician } from '@/lib/map-musician-types'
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

export { project as projectWesternCoordinates }

function unproject(point: MapPoint, region: WesternRegion) {
  const { west, east, south, north } = bounds[region]
  return { lon: west + point.x / 100 * (east - west), lat: north - point.y / 100 * (north - south) }
}

export function westernRegionPointToWorld(point: MapPoint, region: WesternRegion): MapPoint {
  const { lon, lat } = unproject(point, region)
  return project(lon, lat, 'world')
}

export type PlacedMusician = MapMusician & MapPoint
export interface PortraitCluster { id: string; name: string; members: MapMusician[] }
export type PortraitMarker = PlacedMusician & { cluster?: PortraitCluster }

export function hasMapPosition(person: MapMusician): person is PlacedMusician {
  return Number.isFinite(person.x) && Number.isFinite(person.y)
}

// Country polygons and older teacher pins use a 242-degree longitude range.
export const westernLongitudeFraction = (bounds.world.east - bounds.world.west) / 360

export function westernMapPoint(person: MapMusician, region: WesternRegion = 'world'): MapPoint | null {
  if (person.map_revision === WESTERN_FULL_MAP_REVISION && hasMapPosition(person)) {
    const { lon, lat } = unproject({ x: person.x / westernLongitudeFraction, y: person.y }, 'world')
    return project(lon, lat, region)
  }
  if (person.map_revision === WESTERN_MAP_REVISION && hasMapPosition(person)) {
    const { lon, lat } = unproject(person, 'world')
    return project(lon, lat, region)
  }
  if (typeof person.longitude === 'number' && typeof person.latitude === 'number') {
    return project(person.longitude, person.latitude, region)
  }
  if (!hasMapPosition(person)) return null
  // Older custom records store approximate image percentages on the Europe illustration.
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const lon = person.longitude ?? (-25 + clamp((person.x - 14) / 75) * 85)
  const lat = person.latitude ?? (72 - clamp(person.y / 100) * 42)
  return project(lon, lat, region)
}

export function westernRegionContains(person: MapMusician, region: WesternRegion): boolean {
  return inFrame(westernMapPoint(person, region), region)
}

function inFrame(point: MapPoint | null, region: WesternRegion): point is MapPoint {
  return point !== null && point.x >= 0 && point.x <= (region === 'world' ? 100 / westernLongitudeFraction : 100) && point.y >= 0 && point.y <= 100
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

export function groupWesternMusicians(people: MapMusician[], region: WesternRegion, map: WesternMapData) {
  const portraits: PlacedMusician[] = []
  const pointCountries = new Map<string, string>()
  const byCountry = new Map<string, MapMusician[]>()
  for (const person of people) {
    const point = westernMapPoint(person, region)
    if (!inFrame(point, region)) continue
    portraits.push({ ...person, ...point })
    const country = map.countries.find(country => countryContainsPoint(country, point))
    if (!country) continue
    pointCountries.set(person.id, country.id)
    const members = byCountry.get(country.id) ?? []
    members.push(person)
    byCountry.set(country.id, members)
  }
  return { portraits, pointCountries, byCountry, count: portraits.length }
}

export function clusterMapPortraits(people: PlacedMusician[], selectedId: string | null, fitted: MapSize, zoom: number, countries?: Map<string, string>): PortraitMarker[] {
  const markers: PortraitMarker[] = []
  const ordered = [...people].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) ||
    Number(!!b.avatar) - Number(!!a.avatar) || (b.almanac?.importance.match(/★/g)?.length ?? 0) - (a.almanac?.importance.match(/★/g)?.length ?? 0))
  for (const person of ordered) {
    const near = markers.find(marker => {
      const distance = Math.hypot((marker.x - person.x) * fitted.width * zoom / 100, (marker.y - person.y) * fitted.height * zoom / 100)
      return distance < 1 || (ordered.length > 10 && distance < 36 &&
        countries?.has(person.id) && countries.get(marker.id) === countries.get(person.id))
    })
    if (near) {
      near.cluster ??= { id: near.id, name: (near.correctedLocation ?? near.locationLabel ?? near.name) + '附近', members: [{ ...near }] }
      near.cluster.members.push(person)
    } else {
      markers.push({ ...person })
    }
  }
  return markers
}
