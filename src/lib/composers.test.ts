import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHINA_COMPOSERS, CHINA_ERAS, EUROPE_COMPOSERS, EUROPE_ERAS } from './composers'

test('each music history profile has traceable HTTPS references', () => {
  for (const composer of [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS]) {
    assert.ok('sources' in composer && Array.isArray(composer.sources) && composer.sources.length > 0, `${composer.name} 缺少史实来源`)
    for (const source of composer.sources as Array<{ title: string; url: string }>) {
      assert.ok(source.title.trim())
      assert.equal(new URL(source.url).protocol, 'https:')
    }
  }
})

test('built-in profiles have a cited, bounded world location', () => {
  for (const composer of [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS]) {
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
  for (const era of EUROPE_ERAS) {
    assert.ok('chinaContext' in era && typeof era.chinaContext === 'string' && era.chinaContext.trim())
    assert.ok('sources' in era && Array.isArray(era.sources) && era.sources.length > 0)
  }
})

test('representative locations fall in their regions on the complete map images', () => {
  // China bounds refer to the complete GS(2023)2767 sheet. Europe uses its own illustration.
  const regions = [
    { id: 'boji', label: '武汉／湖北', bounds: [60, 63, 62, 66] },
    { id: 'liutianhua', label: '江阴出生地', bounds: [70, 71, 59, 60] },
    { id: 'xianxinghai', label: '澳门出生地', bounds: [60, 61, 87, 88] },
    { id: 'nieer', label: '昆明／云南', bounds: [43, 48, 76, 82] },
    { id: 'bach', label: '德国', bounds: [40, 48, 52, 65] },
    { id: 'mozart', label: '奥地利', bounds: [41, 50, 66, 73] },
    { id: 'beethoven', label: '波恩／德国', bounds: [37, 43, 56, 65] },
    { id: 'chopin', label: '华沙／波兰', bounds: [49, 56, 49, 60] },
    { id: 'debussy', label: '巴黎／法国', bounds: [31, 40, 61, 73] },
    { id: 'stravinsky', label: '俄罗斯西部', bounds: [57, 64, 32, 42] },
  ]
  const composers = [...CHINA_COMPOSERS, ...EUROPE_COMPOSERS]
  for (const { id, label, bounds: [left, right, top, bottom] } of regions) {
    const composer = composers.find(item => item.id === id)
    assert.ok(composer)
    assert.ok(composer.x >= left && composer.x <= right && composer.y >= top && composer.y <= bottom, `${composer.name} 应位于${label}的底图范围`)
  }
  for (const composer of composers) assert.ok(composer.x >= 0 && composer.x <= 100 && composer.y >= 0 && composer.y <= 100)
})
