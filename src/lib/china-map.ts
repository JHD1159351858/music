// Bounds match the Natural Earth frame in scripts/maps/make-western-countries.py.
export function chinaMapPoint(longitude: number, latitude: number) {
  return { x: (longitude - 70) / (139 - 70) * 100, y: (55 - latitude) / (55 - 16) * 100 }
}
