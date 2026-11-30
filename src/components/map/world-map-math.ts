import type { MapMusician } from '@/lib/map-musician-types'

// Natural Earth plate carrée crop: 155°W–80°E, 35°S–75°N.
export function westernMapPoint(person: MapMusician): { x: number; y: number } {
  // Custom records store image percentages from the original Europe illustration.
  const clamp = (value: number) => Math.max(0, Math.min(1, value))
  const lon = person.longitude ?? (-25 + clamp((person.x - 14) / 75) * 85)
  const lat = person.latitude ?? (72 - clamp(person.y / 100) * 42)
  return { x: (lon + 155) / 235 * 100, y: (75 - lat) / 110 * 100 }
}
