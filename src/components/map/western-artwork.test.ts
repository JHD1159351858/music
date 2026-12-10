import assert from 'node:assert/strict'
import { test } from 'node:test'
import { westernLongitudeFraction, westernMapPoint, westernRegionContains, projectWesternCoordinates, westernRegionPointToWorld, type WesternRegion } from './world-map-math'
import { westernArtworkFrames, westernPointFromArtwork, westernPointOnArtwork } from './western-artwork'

test('London, New York and Warsaw land on the same illustration landmarks in overview and regional frames', () => {
  for (const [lon, lat, x, y, local] of [
    [-0.1, 51.5, 918, 348, 'europe'], [-74.02, 40.7, 652, 393, 'americas'], [21, 52.23, 998, 350, 'europe'],
  ] as const) {
    for (const region of ['world', local] as const) {
      const frame = westernArtworkFrames[region]
      const point = westernPointOnArtwork(projectWesternCoordinates(lon, lat, region), region)
      assert.ok(Math.abs(frame.x + point.x * frame.width / 100 - x) < 1e-6)
      assert.ok(Math.abs(frame.y + point.y * frame.height / 100 - y) < 1e-6)
    }
  }
})

test('clicking the displayed position of an existing western pin preserves its stored coordinates', () => {
  for (const region of Object.keys(westernArtworkFrames) as WesternRegion[]) {
    for (const x of [0, 12, 50, 88, 100]) for (const y of [0, 16, 50, 84, 100]) {
      const expected = westernRegionPointToWorld({ x, y }, region)
      const displayed = westernPointOnArtwork({ x, y }, region)
      const stored = westernPointFromArtwork(displayed, region)
      assert.ok(stored && Math.abs(stored.x - expected.x) < 1e-6 && Math.abs(stored.y - expected.y) < 1e-6)
    }
  }
  assert.equal(westernPointFromArtwork({ x: 3, y: 5 }, 'world'), null)
  assert.equal(westernPointFromArtwork({ x: 50, y: 93 }, 'world'), null)
})

test('a birthplace in Hailar is visible on the full illustration and can be saved as a teacher point', () => {
  const source = { longitude: 119.72927, latitude: 49.2104 } as Parameters<typeof westernMapPoint>[0]
  const world = westernMapPoint(source)!
  assert.ok(westernRegionContains(source, 'world'))
  assert.equal(westernRegionContains(source, 'europe'), false)
  const shown = westernPointOnArtwork(world, 'world')
  assert.ok(shown.x > 68 && shown.x < 76 && shown.y > 30 && shown.y < 36)
  const saved = westernPointFromArtwork(shown, 'world')!
  const reopened = westernMapPoint({ x: saved.x * westernLongitudeFraction, y: saved.y, map_revision: 'western-world-geography' } as typeof source)!
  assert.ok(Math.abs(reopened.x - world.x) < 1e-5 && Math.abs(reopened.y - world.y) < 1e-5)
})
