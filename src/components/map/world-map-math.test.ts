import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { MapMusician } from '@/lib/map-musician-types'
import { EUROPE_COMPOSERS } from '@/lib/composers'
import { westernMapPoint, westernRegionPointToWorld, westernRegionContains, countryContainsPoint, groupWesternMusicians, clusterMapPortraits, type WesternCountry, type WesternMapData, type WesternRegion } from './world-map-math'

test('western geography matches the bounds of the Natural Earth country maps', () => {
  assert.deepEqual(westernMapPoint({ longitude: -180, latitude: 84 } as MapMusician), { x: 0, y: 0 })
  assert.deepEqual(westernMapPoint({ longitude: 62, latitude: -60 } as MapMusician), { x: 100, y: 100 })
  const brooklyn = westernMapPoint({ longitude: -73.9442, latitude: 40.6782, x: 99, y: 99 } as MapMusician)
  assert.ok(brooklyn)
  assert.ok(Math.abs(brooklyn.x - 43.82) < 0.01)
  assert.ok(Math.abs(brooklyn.y - 30.08) < 0.01)
  assert.equal(westernRegionContains({ longitude: -73.9442, latitude: 40.6782 } as MapMusician, 'europe'), false)
  assert.equal(westernRegionContains({ longitude: -73.9442, latitude: 40.6782 } as MapMusician, 'americas'), true)
})

test('legacy points still appear inside the European area of the same geography', () => {
  for (const x of [0, 50, 100]) for (const y of [0, 50, 100]) {
    const point = westernMapPoint({ x, y } as MapMusician)
    assert.ok(point)
    assert.ok(point.x > 63 && point.x < 100 && point.y > 2 && point.y < 42)
    assert.equal(westernRegionContains({ x, y } as MapMusician, 'europe'), true)
  }
})

test('new European and American teacher points are stored in the same full map coordinates', () => {
  for (const region of ['europe', 'americas'] as const) {
    const world = westernRegionPointToWorld({ x: 35, y: 62 }, region)
    const point = westernMapPoint({ ...world, map_revision: 'western-ne-50m' } as MapMusician, region)
    assert.ok(point)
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
  for (const [id, countryId] of Object.entries(countries)) {
    const composer = EUROPE_COMPOSERS.find(person => person.id === id)
    assert.ok(composer, id)
    const region = composer.id === 'gershwin' ? 'americas' : 'europe'
    const country = data.regions[region].countries.find(entry => entry.id === countryId)
    assert.ok(country, composer.name)
    const point = westernMapPoint(composer as MapMusician, region)
    assert.ok(point && countryContainsPoint(country, point), composer.name)
  }
})

test('birthplace controls country membership and unknown birthplaces stay unplaced', () => {
  const { regions } = JSON.parse(readFileSync('public/maps/western-countries.json', 'utf8')) as { regions: Record<WesternRegion, WesternMapData> }
  const people = [
    { id: 'paris', longitude: 2.35, latitude: 48.86, almanac: { country: '法国出生／美国' } },
    { id: 'unknown', almanac: { country: '法国' } },
  ] as MapMusician[]
  const europe = groupWesternMusicians(people, 'europe', regions.europe)
  const americas = groupWesternMusicians(people, 'americas', regions.americas)
  assert.deepEqual(europe.byCountry.get('FRA'), [people[0]])
  assert.equal(americas.count, 0)
  assert.equal(europe.count, 1)
  assert.equal(europe.portraits[0].id, 'paris')
})

test('a numbered anchor lists exactly its nearby musicians and retains the selected birthplace', () => {
  const { regions } = JSON.parse(readFileSync('public/maps/western-countries.json', 'utf8')) as { regions: Record<WesternRegion, WesternMapData> }
  const people = Array.from({ length: 12 }, (_, index) => ({ id: String(index), longitude: 2.35, latitude: 48.86 }) as MapMusician)
  people.push({ id: 'lyon', longitude: 4.83, latitude: 45.76 } as MapMusician)
  const group = groupWesternMusicians(people, 'europe', regions.europe)
  const markers = clusterMapPortraits(group.portraits, '10', { width: 800, height: 500 }, 2, group.pointCountries)
  assert.equal(markers.length, 2)
  assert.equal(markers[0].id, '10')
  assert.equal(markers[0].x, westernMapPoint(people[10], 'europe')?.x)
  assert.deepEqual(new Set(markers[0].cluster?.members.map(member => member.id)), new Set(people.slice(0, 12).map(member => member.id)))
  assert.equal(markers[1].id, 'lyon')
})
