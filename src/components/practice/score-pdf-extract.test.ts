import assert from 'node:assert/strict'
import test from 'node:test'
import { PDFDocument, PDFName, PDFPageLeaf } from 'pdf-lib'
import { MAX_SCORE_PAGES } from '@/lib/score-pages'
import { extractScorePdfs } from './score-pdf'

async function collection() {
  const pdf = await PDFDocument.create()
  for (const width of [180, 260, 340, 420]) pdf.addPage([width, 640])
  return new File([new Uint8Array(await pdf.save())], '合订本.pdf', { type: 'application/pdf' })
}

test('uses the original file for a full score in the original order', async () => {
  const file = await collection()
  const [saved] = await extractScorePdfs(file, [[1, 2, 3, 4]], 4, new AbortController().signal, () => {})
  assert.equal(saved, file)
})

test('reports damaged or encrypted files when extracting selected pages', async () => {
  const file = await collection()
  const signal = new AbortController().signal
  await assert.rejects(extractScorePdfs(new File(['not a PDF'], '错误.pdf'), [[2]], 4, signal, () => {}), /无法读取 PDF/)
  const locked = await PDFDocument.load(await file.arrayBuffer())
  locked.context.trailerInfo.Encrypt = locked.context.register(locked.context.obj({ Filter: 'Standard' }))
  const encrypted = new File([new Uint8Array(await locked.save())], '上锁.pdf')
  await assert.rejects(extractScorePdfs(encrypted, [[2]], 4, signal, () => {}), /已加密/)
})

test('creates one PDF per selection with only its ordered original pages', async () => {
  const file = await collection()
  const progress: number[][] = []
  const files = await extractScorePdfs(file, [[3, 1], [4, 3], [4, 3, 2, 1]], 4, new AbortController().signal, (done, total) => progress.push([done, total]))
  const pageWidths = await Promise.all(files.map(async saved => {
    assert.equal(saved.type, 'application/pdf')
    const pdf = await PDFDocument.load(await saved.arrayBuffer())
    return pdf.getPages().map(page => page.getWidth())
  }))
  assert.deepEqual(pageWidths, [[340, 180], [420, 340], [420, 340, 260, 180]])
  assert.deepEqual(progress, [[0, 3], [1, 3], [2, 3], [3, 3]])
})

test('rejects missing, excessive and invalid page selections', async () => {
  const file = await collection()
  const signal = new AbortController().signal
  for (const groups of [[], [[]], [Array.from({ length: MAX_SCORE_PAGES + 1 }, (_, i) => i + 1)]]) {
    await assert.rejects(extractScorePdfs(file, groups, 4, signal, () => {}), /每份琴谱/)
  }
  for (const groups of [[[0]], [[5]], [[1.5]]]) {
    await assert.rejects(extractScorePdfs(file, groups, 4, signal, () => {}), /页码/)
  }
})

test('an internal link does not embed an omitted score as a hidden page', async () => {
  const book = await PDFDocument.load(await (await collection()).arrayBuffer())
  const link = book.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 10, 20], Dest: [book.getPage(2).ref, 'Fit'] })
  book.getPage(0).node.set(PDFName.of('Annots'), book.context.obj([book.context.register(link)]))
  const file = new File([new Uint8Array(await book.save())], '带目录的琴谱.pdf')
  const files = await extractScorePdfs(file, [[1], [3]], 4, new AbortController().signal, () => {})
  for (const [index, saved] of files.entries()) {
    const pdf = await PDFDocument.load(await saved.arrayBuffer())
    const storedPages = pdf.context.enumerateIndirectObjects().filter(([, object]) => object instanceof PDFPageLeaf)
    assert.equal(storedPages.length, 1)
    assert.equal(pdf.getPage(0).getWidth(), index === 0 ? 180 : 340)
  }
})

test('honors cancellation between songs', async () => {
  const controller = new AbortController()
  const file = await collection()
  await assert.rejects(extractScorePdfs(file, [[1], [2]], 4, controller.signal, done => {
    if (done === 1) controller.abort()
  }), { name: 'AbortError' })
})
