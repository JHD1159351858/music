import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { MapMusician } from '@/lib/map-musician-types'
import { EUROPE_COMPOSERS } from '@/lib/composers'
import { westernMapPoint, westernRegionPointToWorld, westernRegionContains, countryContainsPoint, type WesternCountry, type WesternMapData, type WesternRegion } from './world-map-math'

test('western geography matches the bounds of the Natural Earth country maps', () => {
  assert.deepEqual(westernMapPoint({ longitude: -180, latitude: 84 } as MapMusician), { x: 0, y: 0 })
  assert.deepEqual(westernMapPoint({ longitude: 62, latitude: -60 } as MapMusician), { x: 100, y: 100 })
  const brooklyn = westernMapPoint({ longitude: -73.9442, latitude: 40.6782, x: 99, y: 99 } as MapMusician)
  assert.ok(Math.abs(brooklyn.x - 43.82) < 0.01)
  assert.ok(Math.abs(brooklyn.y - 30.08) < 0.01)
  assert.equal(westernRegionContains({ longitude: -73.9442, latitude: 40.6782 } as MapMusician, 'europe'), false)
  assert.equal(westernRegionContains({ longitude: -73.9442, latitude: 40.6782 } as MapMusician, 'americas'), true)
})

test('legacy points still appear inside the European area of the same geography', () => {
  for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) {
    const point = westernMapPoint({ x, y } as MapMusician)
    assert.ok(point.x > 63 && point.x < 100 && point.y > 2 && point.y < 42)
    assert.equal(westernRegionContains({ x, y } as MapMusician, 'europe'), true)
  }
})

test('new European and American teacher points are stored in the same full map coordinates', () => {
  for (const region of ['europe', 'americas'] as const) {
    const world = westernRegionPointToWorld({ x: 35, y: 62 }, region)
    const point = westernMapPoint({ ...world, map_revision: 'western-ne-50m' } as MapMusician, region)
    assert.ok(Math.abs(point.x - 35) < 1e-8)
    assert.ok(Math.abs(point.y - 62) < 1e-8)
  }
})

test('a country contains land in multiple polygons while excluding polygon holes', () => {
  const country: WesternCountry = { id: 'example', name: '测试', rank: 1, label: { x: 1, y: 1 }, polygons: [
    [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], [[3, 3], [7, 3], [7, 7], [3, 7], [3, 3]]],
    [[[20, 20], [25, 20], [25, 25], [20, 25], [20, 20]]],
  ] }
  assert.equal(countryContainsPoint(country, { x: 1, y: 1 }), true)
  assert.equal(countryContainsPoint(country, { x: 4, y: 4 }), false)
  assert.equal(countryContainsPoint(country, { x: 21, y: 21 }), true)
  assert.equal(countryContainsPoint(country, { x: 15, y: 15 }), false)
})

test('actual Natural Earth boundaries contain the builtin composers in the expected countries', () => {
  const data = JSON.parse(readFileSync('public/maps/western-countries.json', 'utf8')) as { regions: Record<WesternRegion, WesternMapData> }
  const countries: Record<string, string> = { bach: 'DEU', mozart: 'AUT', beethoven: 'DEU', chopin: 'POL', debussy: 'FRA', stravinsky: 'RUS', gershwin: 'USA' }
  for (const composer of EUROPE_COMPOSERS) {
    const region = composer.id === 'gershwin' ? 'americas' : 'europe'
    const country = data.regions[region].countries.find(entry => entry.id === countries[composer.id])
    assert.ok(country, composer.name)
    assert.ok(countryContainsPoint(country, westernMapPoint(composer as MapMusician, region)), composer.name)
  }
})
