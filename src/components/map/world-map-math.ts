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
export type PortraitMarker = PlacedMusician & { countryGroup?: { id: string; name: string; count: number } }

export function hasMapPosition(person: MapMusician): person is PlacedMusician {
  return Number.isFinite(person.x) && Number.isFinite(person.y)
}

export function westernMapPoint(person: MapMusician, region: WesternRegion = 'world'): MapPoint | null {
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
  return inFrame(westernMapPoint(person, region))
}

function inFrame(point: MapPoint | null): point is MapPoint {
  return point !== null && point.x >= 0 && point.x <= 100 && point.y >= 0 && point.y <= 100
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

// Keep the workbook wording in the profile. Match only explicit countries here;
// parentage, historical regions and ambiguous city names are not modern countries.
function almanacCountryNames(label: string) {
  return label.split(/[／（）]/).map(part => part.trim()
    .replace(/^(?:今|后移居|后居|后入|活跃于)/, '').replace(/(?:出生|活动|籍)$/, ''))
}

export function groupWesternMusicians(people: MapMusician[], region: WesternRegion, map: WesternMapData, world: WesternMapData) {
  // The Europe and Americas map clips overlap, and include overseas territories.
  // A national affiliation uses the country's main label in the full map.
  const countryNames = new Map(world.countries.filter(country => {
    const { lon, lat } = unproject(country.label, 'world')
    return inFrame(project(lon, lat, region))
  }).map(country => [country.name, country.id]))
  const portraits: PlacedMusician[] = []
  const pointCountries = new Map<string, string>()
  const byCountry = new Map<string, MapMusician[]>()
  let count = 0
  for (const person of people) {
    const ids = new Set<string>()
    for (const name of almanacCountryNames(person.almanac?.country ?? '')) {
      const id = countryNames.get(name)
      if (id) ids.add(id)
    }
    const point = westernMapPoint(person, region)
    if (inFrame(point)) {
      portraits.push({ ...person, ...point })
      const country = map.countries.find(country => countryContainsPoint(country, point))
      if (country) {
        ids.add(country.id)
        pointCountries.set(person.id, country.id)
      }
    }
    for (const id of ids) {
      const group = byCountry.get(id)
      if (group) group.push(person)
      else byCountry.set(id, [person])
    }
    if (ids.size || inFrame(point)) count++
  }
  return { portraits, pointCountries, byCountry, count }
}

export function westernPortraitMarkers(group: ReturnType<typeof groupWesternMusicians>, map: WesternMapData, selectedId: string | null, fitted: MapSize, zoom: number): PortraitMarker[] {
  const markers: PortraitMarker[] = []
  const ordered = [...group.portraits].sort((a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) ||
    Number(!!b.avatar) - Number(!!a.avatar) || (b.almanac?.importance.match(/★/g)?.length ?? 0) - (a.almanac?.importance.match(/★/g)?.length ?? 0))
  for (const person of ordered) {
    // Keep separated cities visible. In a dense area, grouped people can still
    // be selected individually; the selected person's actual pin is placed first.
    if (ordered.length > 10 && group.pointCountries.has(person.id) && markers.some(other =>
      Math.hypot((other.x - person.x) * fitted.width * zoom / 100, (other.y - person.y) * fitted.height * zoom / 100) < 45)) continue
    markers.push(person)
  }
  const visible = new Set(markers.map(person => person.id))
  for (const country of map.countries) {
    const members = group.byCountry.get(country.id)?.filter(person =>
      !visible.has(person.id) && (!group.pointCountries.has(person.id) || group.pointCountries.get(person.id) === country.id))
    if (!members?.length) continue
    const face = members.find(person => person.id === selectedId) ?? members.find(person => person.avatar) ?? members[0]
    markers.push({ ...face, ...country.label, countryGroup: { id: country.id, name: country.name, count: members.length } })
  }
  return markers
}
