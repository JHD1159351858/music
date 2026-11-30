import type { TeachingScore } from './teaching-types'

type SearchableScore = Pick<TeachingScore, 'title' | 'composer' | 'category'> & Partial<Pick<TeachingScore, 'score_type' | 'period' | 'score_style' | 'tips'>>

export function matchesScoreQuery(score: SearchableScore, query: string): boolean {
  const fields = [score.title, score.composer, score.category === 'domestic' ? '国内 中国' : '国外 外国', score.score_type, score.period, score.score_style, score.tips]
  const text = fields.filter(Boolean).join(' ').normalize('NFKC').toLowerCase()
  return query.normalize('NFKC').toLowerCase().trim().split(/\s+/).every(keyword => text.includes(keyword))
}
