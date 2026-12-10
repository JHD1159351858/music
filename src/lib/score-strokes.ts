import type { ScorePage } from './teaching-types'

export type InkTool = 'highlighter' | 'marker'
export type ScoreTool = InkTool | 'erase' | 'read'
export type InkPoint = [number, number]
export interface ScoreStroke { id: string; tool: InkTool; points: InkPoint[] }

export function inkEndpoint(id: string, pageIndex: number, page?: ScorePage) {
  return '/api/scores/' + encodeURIComponent(id) + '/marks?' + new URLSearchParams({ page: String(pageIndex), file: pageFileKey(page) }).toString()
}

export function isPdfPage(page?: ScorePage) {
  return page?.file_type === 'application/pdf' || /\.pdf(?:[?#]|$)/i.test(page?.file_name ?? page?.image_url ?? '')
}

export function pageFileKey(page?: ScorePage) {
  if (page?.file_id) return page.file_id
  if (!page?.image_url) return ''
  // The public request only needs a revision hint; keep legacy URL query strings out of request logs.
  let hash = 2166136261
  for (let i = 0; i < page.image_url.length; i++) hash = Math.imul(hash ^ page.image_url.charCodeAt(i), 16777619)
  return 'legacy-' + (hash >>> 0).toString(36)
}
