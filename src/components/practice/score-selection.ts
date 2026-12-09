export const isPdfFile = (file: File) => /\.pdf$/i.test(file.name) || file.type === 'application/pdf'

export type ScoreSelectionPlan =
  | { kind: 'import-pdfs'; pdfs: File[]; rest: File[] }
  | { kind: 'pick-pages'; pdf: File }
  | { kind: 'files'; files: File[] }

/**
 * 决定一次选择的文件如何入队：
 * - 多份 PDF、PDF 与图片混选、编辑中追加、教师选 PDF → 每份 PDF 逐页转图后各成一首
 * - 个人（学生）只选了一份 PDF → 先进选页器确认页码
 */
export function planScoreSelection(files: File[], options: { isTeacher: boolean; hasDraft: boolean }): ScoreSelectionPlan {
  const pdfs = files.filter(isPdfFile)
  if (!pdfs.length) return { kind: 'files', files }
  const rest = files.filter((file) => !isPdfFile(file))
  if (options.hasDraft || options.isTeacher || pdfs.length > 1 || files.length > 1) {
    return { kind: 'import-pdfs', pdfs, rest }
  }
  return { kind: 'pick-pages', pdf: pdfs[0] }
}
