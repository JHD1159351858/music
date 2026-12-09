import assert from 'node:assert/strict'
import { test } from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { readCompressedScore } from './mxl'

const score = '<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list></score-partwise>'

test('按 container.xml 的 rootfile 读取压缩谱面', () => {
  const zip = zipSync({
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="scores/main.xml"/></rootfiles></container>'),
    'scores/main.xml': strToU8(score),
    'other.xml': strToU8('<other/>'),
  })
  assert.equal(readCompressedScore(Buffer.from(zip)), score)
})

test('没有 container.xml 时退回包内第一个 MusicXML', () => {
  assert.equal(readCompressedScore(Buffer.from(zipSync({ 'score.musicxml': strToU8(score) }))), score)
})

test('损坏的压缩包与缺少谱面的压缩包给出可读错误', () => {
  assert.throws(() => readCompressedScore(Buffer.from('not a zip')), /无法解压/)
  assert.throws(() => readCompressedScore(Buffer.from(zipSync({ 'readme.txt': strToU8('x') }))), /未找到 MusicXML/)
})
