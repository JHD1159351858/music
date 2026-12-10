import assert from 'node:assert/strict'
import test from 'node:test'
import { performanceQuestion, performances } from './music-performances'

test('演奏资料区分作者、乐章及作品号', () => {
  assert.equal(performances('牧童短笛', '贺绿汀').length, 2)
  assert.deepEqual(performances('牧童短笛', '贝多芬'), [])
  assert.deepEqual(performances('月光', ''), [])
  assert.ok(performanceQuestion('想听《月光奏鸣曲》第一乐章', '贝多芬').some(item => item.kind === 'video'))
  assert.deepEqual(performanceQuestion('想听《月光奏鸣曲》第三乐章', '贝多芬').map(item => item.kind), ['search'])
  assert.deepEqual(performanceQuestion('肖邦《降E大调夜曲》Op.55 No.2', '').map(item => item.kind), ['search'])
  assert.deepEqual(performanceQuestion('如何放松手腕？', ''), [])
})
