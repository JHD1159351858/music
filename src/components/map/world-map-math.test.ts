import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { MapMusician } from '@/lib/map-musician-types'
import { westernMapPoint } from './world-map-math'

test('western geography matches the bounds of the offline coastline image', () => {
  assert.deepEqual(westernMapPoint({ longitude: -155, latitude: 75 } as MapMusician), { x: 0, y: 0 })
  assert.deepEqual(westernMapPoint({ longitude: 80, latitude: -35 } as MapMusician), { x: 100, y: 100 })
  const brooklyn = westernMapPoint({ longitude: -73.9442, latitude: 40.6782, x: 99, y: 99 } as MapMusician)
  assert.ok(Math.abs(brooklyn.x - 34.49) < 0.01)
  assert.ok(Math.abs(brooklyn.y - 31.20) < 0.01)
})

test('legacy points still appear inside the European area of the same geography', () => {
  for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) {
    const point = westernMapPoint({ x, y } as MapMusician)
    assert.ok(point.x > 54 && point.x < 92 && point.y > 2 && point.y < 42)
  }
})
