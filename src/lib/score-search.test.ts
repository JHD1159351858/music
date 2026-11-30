import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchesScoreQuery } from './score-search'

const score = { title: 'Moonlight 月光奏鸣曲', composer: 'Beethoven 贝多芬', category: 'foreign', score_type: '奏鸣曲', period: '19世纪', score_style: '古典', tips: '注意踏板与旋律线条' } as const

test('score keywords match across name, composer, classifications and teaching tips', () => {
  for (const query of [' 贝多芬 月光 ', 'MOONLIGHT beethoven', '古典 奏鸣曲', '国外 19世纪 踏板']) {
    assert.equal(matchesScoreQuery(score, query), true, query)
  }
  assert.equal(matchesScoreQuery(score, '月光 肖邦'), false)
  assert.equal(matchesScoreQuery(score, '   '), true)
})

test('search treats punctuation literally and supports legacy missing optional metadata', () => {
  assert.equal(matchesScoreQuery(score, '%'), false)
  assert.equal(matchesScoreQuery({ title: '练习曲_1%', composer: '作者', category: 'domestic' }, '_1%'), true)
  assert.equal(matchesScoreQuery({ title: '练习曲', composer: '作者', category: 'domestic' }, '中国 作者'), true)
})
