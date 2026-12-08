import type { MapPoint } from './map-viewport-math'

export interface ArtworkLandmark { stored: MapPoint; artwork: MapPoint }

// Interpolate inside the same landmark triangle in either direction. Both coordinate
// systems are 0–100 percentages; include the frame corners to cover the entire image.
export function transformArtworkPoint(point: MapPoint, landmarks: readonly ArtworkLandmark[], triangles: readonly (readonly number[])[], from: keyof ArtworkLandmark): MapPoint | null {
  const to = from === 'stored' ? 'artwork' : 'stored'
  for (const indices of triangles) {
    const [a, b, c] = indices.map(index => landmarks[index][from])
    const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
    const u = ((point.x - a.x) * (c.y - a.y) - (point.y - a.y) * (c.x - a.x)) / det
    const v = ((b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x)) / det
    if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) continue
    const [p, q, r] = indices.map(index => landmarks[index][to])
    return {
      x: Math.min(100, Math.max(0, p.x + u * (q.x - p.x) + v * (r.x - p.x))),
      y: Math.min(100, Math.max(0, p.y + u * (q.y - p.y) + v * (r.y - p.y))),
    }
  }
  return null
}
