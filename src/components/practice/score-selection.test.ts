import assert from 'node:assert/strict'
import test from 'node:test'
import { planScoreSelection } from './score-selection'

const pdf = (name: string) => new File(['%PDF-1.4'], name, { type: 'application/pdf' })
const image = (name: string) => new File(['img'], name, { type: 'image/png' })

test('个人一次选多份 PDF 时全部入队，每份各成一首', () => {
  const files = [pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf')]
  const plan = planScoreSelection(files, { isTeacher: false, hasDraft: false })
  assert.equal(plan.kind, 'import-pdfs')
  assert.deepEqual(plan.kind === 'import-pdfs' ? plan.pdfs.map(file => file.name) : [], ['a.pdf', 'b.pdf', 'c.pdf'])
})

test('个人只选一份 PDF 时先进选页器', () => {
  const plan = planScoreSelection([pdf('a.pdf')], { isTeacher: false, hasDraft: false })
  assert.equal(plan.kind, 'pick-pages')
})

test('个人 PDF 与图片混选时 PDF 入队，图片留在当前草稿', () => {
  const plan = planScoreSelection([pdf('a.pdf'), image('p1.png')], { isTeacher: false, hasDraft: false })
  assert.equal(plan.kind, 'import-pdfs')
  assert.deepEqual(plan.kind === 'import-pdfs' ? plan.rest.map(file => file.name) : [], ['p1.png'])
})

test('编辑中追加 PDF 时并入当前曲目', () => {
  const plan = planScoreSelection([pdf('a.pdf')], { isTeacher: false, hasDraft: true })
  assert.equal(plan.kind, 'import-pdfs')
})

test('教师选 PDF 与纯图片选择走原有路径', () => {
  assert.equal(planScoreSelection([pdf('a.pdf')], { isTeacher: true, hasDraft: false }).kind, 'import-pdfs')
  assert.equal(planScoreSelection([image('a.png'), image('b.png')], { isTeacher: false, hasDraft: false }).kind, 'files')
})
