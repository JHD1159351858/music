import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { CHINA_COMPOSERS, CHINA_ERAS, EUROPE_COMPOSERS, EUROPE_ERAS } from './composers'

import { musicianSearchIndex, searchMusicians } from './musician-search'

const existingWesternIds = ['bach', 'mozart', 'beethoven', 'chopin', 'debussy', 'stravinsky', 'gershwin']
const locatedProfiles = [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS.filter(person => existingWesternIds.includes(person.id))]

test('the full western almanac is built in once, including previously mapped musicians', () => {
  assert.equal(EUROPE_COMPOSERS.length, 277)
  assert.equal(new Set(EUROPE_COMPOSERS.map(person => person.id)).size, 277)
  assert.equal(new Set(EUROPE_COMPOSERS.map(person => person.almanac?.originalName)).size, 277)
  assert.deepEqual(EUROPE_ERAS.map(era => EUROPE_COMPOSERS.filter(person => person.era === era.id).length), [44, 50, 41, 61, 10, 71])
  for (const person of EUROPE_COMPOSERS) {
    assert.ok(person.almanac?.name && person.almanac.originalName && person.almanac.country)
    if (!existingWesternIds.includes(person.id)) {
      assert.equal(person.x, undefined)
      assert.equal(person.y, undefined)
      if (person.locationKind === 'birthplace') {
        assert.ok(Number.isFinite(person.longitude) && Number.isFinite(person.latitude))
        assert.ok(person.locationLabel && person.sources.some(source => source.supportsLocation))
      } else {
        assert.equal(person.longitude, undefined)
        assert.equal(person.latitude, undefined)
      }
    }
  }
  const unknown = EUROPE_COMPOSERS.find(person => person.almanac?.originalName === 'Johannes Zumpe')
  assert.ok(unknown && unknown.almanac)
  assert.equal(unknown.almanac.birthYear, null)
  assert.equal(unknown.almanac.deathYear, null)
  assert.equal(unknown.years, '生卒年未载')
  assert.equal(EUROPE_COMPOSERS.find(person => person.id === 'debussy')?.era, 'impressionist')
})

test('western map portraits use credited local images and linked birthplaces have valid coordinates', () => {
  for (const era of EUROPE_ERAS) {
    assert.ok(EUROPE_COMPOSERS.some(person => person.era === era.id && person.portrait), era.label)
  }
  for (const person of EUROPE_COMPOSERS) {
    if (person.portrait) {
      assert.equal(person.portrait.image, person.avatar)
      assert.match(person.avatar, /^\/avatars\/western\/[a-z0-9-]+\.webp$/)
      assert.equal(readFileSync('public' + person.avatar).toString('ascii', 8, 12), 'WEBP')
      assert.ok(person.portrait.credit.trim() && person.portrait.license.trim())
      assert.equal(new URL(person.portrait.source).protocol, 'https:')
    }
    if (person.longitude !== undefined || person.latitude !== undefined) {
      assert.ok(person.longitude !== undefined && Math.abs(person.longitude) <= 180)
      assert.ok(person.latitude !== undefined && Math.abs(person.latitude) <= 90)
      assert.ok(person.locationLabel && person.sources.some(source => source.supportsLocation && new URL(source.url).protocol === 'https:'))
    }
  }
})

test('each original mapped profile retains its traceable HTTPS references', () => {
  for (const composer of locatedProfiles) {
    assert.ok('sources' in composer && Array.isArray(composer.sources) && composer.sources.length > 0, `${composer.name} 缺少史实来源`)
    for (const source of composer.sources as Array<{ title: string; url: string }>) {
      assert.ok(source.title.trim())
      assert.equal(new URL(source.url).protocol, 'https:')
    }
  }
})

test('mapped profiles have a cited, bounded world location', () => {
  for (const composer of locatedProfiles) {
    assert.ok(composer.locationLabel?.trim(), `${composer.name} 缺少地图地点说明`)
    assert.ok(composer.locationKind === 'birthplace' || composer.locationKind === 'associated')
    assert.ok(typeof composer.longitude === 'number' && composer.longitude >= -180 && composer.longitude <= 180, `${composer.name} 经度越界`)
    assert.ok(typeof composer.latitude === 'number' && composer.latitude >= -90 && composer.latitude <= 90, `${composer.name} 纬度越界`)
    assert.ok(composer.sources.some(source => source.supportsLocation), `${composer.name} 缺少地点依据`)
  }
})

test('western history includes a sourced composer born outside Europe', () => {
  assert.ok(EUROPE_COMPOSERS.some(composer => composer.birthRegion !== 'europe' && composer.locationKind === 'birthplace'))
})

test('China eras all contain a profile and Europe eras include sourced Chinese context', () => {
  for (const era of CHINA_ERAS) assert.ok(CHINA_COMPOSERS.some(composer => composer.era === era.id), `${era.label} 尚无人选`)
  for (const id of ['baroque', 'classical', 'romantic', 'modern20']) {
    const era = EUROPE_ERAS.find(item => item.id === id)
    assert.ok(era)
    assert.ok('chinaContext' in era && typeof era.chinaContext === 'string' && era.chinaContext.trim())
    assert.ok('sources' in era && Array.isArray(era.sources) && era.sources.length > 0)
  }
})

test('representative locations fall in their regions on the map', () => {
  // China uses the Natural Earth frame (70°–139°E, 16°–55°N).
  const regions = [
    { id: 'boji', label: '武汉／湖北', bounds: [64, 65, 62, 63] },
    { id: 'liutianhua', label: '江阴出生地', bounds: [72, 73, 59, 60] },
    { id: 'xianxinghai', label: '澳门出生地', bounds: [63, 64, 84, 85] },
    { id: 'nieer', label: '昆明／云南', bounds: [47, 48, 77, 78] },
    { id: 'bach', label: '德国', bounds: [40, 48, 52, 65] },
    { id: 'mozart', label: '奥地利', bounds: [41, 50, 66, 73] },
    { id: 'beethoven', label: '波恩／德国', bounds: [37, 43, 56, 65] },
    { id: 'chopin', label: '华沙／波兰', bounds: [49, 56, 49, 60] },
    { id: 'debussy', label: '巴黎／法国', bounds: [31, 40, 61, 73] },
    { id: 'stravinsky', label: '俄罗斯西部', bounds: [57, 64, 32, 42] },
  ]
  for (const { id, label, bounds: [left, right, top, bottom] } of regions) {
    const composer = locatedProfiles.find(item => item.id === id)
    assert.ok(composer && composer.x !== undefined && composer.y !== undefined)
    assert.ok(composer.x >= left && composer.x <= right && composer.y >= top && composer.y <= bottom, `${composer.name} 应位于${label}的底图范围`)
  }
  for (const composer of locatedProfiles) assert.ok(composer.x !== undefined && composer.y !== undefined && composer.x >= 0 && composer.x <= 100 && composer.y >= 0 && composer.y <= 100)
})

test('musician lookup accepts common translations, homophones and unaccented names across periods', () => {
  const index = musicianSearchIndex([...CHINA_COMPOSERS, ...EUROPE_COMPOSERS])
  for (const [query, id] of [['萧邦', 'chopin'], ['贝多分', 'beethoven'], ['莫札特', 'mozart'], ['zhenglvcheng', 'zhenglvcheng'], ['郑富恩', 'zhenglvcheng']]) {
    assert.equal(searchMusicians(index, query, 'ancient')[0]?.id, id, query)
  }
})
