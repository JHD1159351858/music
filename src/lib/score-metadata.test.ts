import assert from 'node:assert/strict'
import test from 'node:test'
import { guessScoreIdentity, matchComposer } from './score-metadata'

test('文件名里的作曲家与作品号可补出题名', () => {
  const result = guessScoreIdentity({ fileName: 'mozart-12-variations-on-ah-vous-dirai-je-maman-k265.mxl' })
  assert.equal(result.composer, '莫扎特')
  assert.equal(result.title, '12 Variations on Ah Vous Dirai Je Maman（K. 265）')
  assert.equal(result.basis, 'file-name')
  assert.equal(result.composerRecord?.id, 'mozart')
})

test('中文文件名同样能匹配年表条目', () => {
  const result = guessScoreIdentity({ fileName: '巴赫-g小调赋格-bwv578.musicxml' })
  assert.equal(result.composer, '巴赫')
  assert.equal(result.title, 'G小调赋格（BWV 578）')
})

test('谱面已有元数据时不覆盖，来源标记为谱面', () => {
  const result = guessScoreIdentity({ title: '练习曲', composer: '肖邦', fileName: 'mozart-k265.mxl' })
  assert.deepEqual({ title: result.title, composer: result.composer, basis: result.basis }, { title: '练习曲', composer: '肖邦', basis: 'score' })
})

test('通用文件名不当作题名', () => {
  const result = guessScoreIdentity({ fileName: 'test.musicxml' })
  assert.equal(result.title, null)
  assert.equal(result.composer, null)
})

test('同名作曲家优先取年表核心条目而不是同名亲属', () => {
  assert.equal(matchComposer('mozart')?.name, '莫扎特')
  assert.equal(matchComposer('ludwig van beethoven')?.name, '贝多芬')
  assert.equal(matchComposer('不存在的作曲家名'), null)
})
