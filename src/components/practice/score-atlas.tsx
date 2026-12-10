'use client'

import { useState, type CSSProperties } from 'react'
import { ChevronLeft, ChevronRight, Disc3, X } from 'lucide-react'
import './score-atlas.css'

type AtlasScore = { composer: string; period: string | null }
type Dimension = keyof AtlasScore
export const UNLISTED_PERIOD = '时期未标注'
const UNLISTED_COMPOSER = '作曲家未标注'
const PAGE_SIZE = 6

export function atlasLabel(score: AtlasScore, dimension: Dimension) {
  return score[dimension]?.trim() || (dimension === 'composer' ? UNLISTED_COMPOSER : UNLISTED_PERIOD)
}

interface AtlasProps {
  scope: string
  catalog: readonly AtlasScore[]
  candidates: readonly AtlasScore[]
  matchedCount: number
  composer: string | null
  period: string
  onComposer: (value: string | null) => void
  onPeriod: (value: string) => void
}

export function ScoreAtlas({ scope, catalog, candidates, matchedCount, composer, period, onComposer, onPeriod }: AtlasProps) {
  const [dimension, setDimension] = useState<Dimension>('composer')
  const [page, setPage] = useState(0)
  const counts = new Map<string, number>()
  for (const score of candidates) {
    if (dimension === 'composer' && period !== 'all' && period !== atlasLabel(score, 'period')) continue
    if (dimension === 'period' && composer !== null && composer !== atlasLabel(score, 'composer')) continue
    const label = atlasLabel(score, dimension)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  const groups = Array.from(counts).sort(([a, ac], [b, bc]) => bc - ac || a.localeCompare(b, 'zh-CN'))
  const pageCount = Math.ceil(groups.length / PAGE_SIZE)
  const currentPage = Math.min(page, Math.max(0, pageCount - 1))
  const nodes = groups.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE)
  const selected = dimension === 'composer' ? composer : period === 'all' ? null : period
  const composerCount = new Set(catalog.map(score => score.composer.trim()).filter(Boolean)).size
  const periodCount = new Set(catalog.map(score => score.period?.trim()).filter(Boolean)).size
  const largestCount = groups[0]?.[1] || 1
  const pick = (label: string) => {
    if (dimension === 'composer') onComposer(selected === label ? null : label)
    else onPeriod(selected === label ? 'all' : label)
  }

  return <section aria-label={`${scope}曲目分布`} className="score-atlas">
    <div className="score-atlas-copy">
      <div className="score-atlas-scope"><Disc3 aria-hidden size={16} />{scope}</div>
      <h2>曲目星图</h2>
      <p className="score-atlas-stats"><span>收录 <b>{catalog.length}</b> 套</span><span><b>{composerCount}</b> 位作曲家</span><span><b>{periodCount}</b> 个时期</span></p>
      <div className="score-atlas-dimensions" role="group" aria-label="曲目分布维度">
        {(['composer', 'period'] as const).map(key => <button type="button" key={key} aria-pressed={dimension === key}
          onClick={() => { setDimension(key); setPage(0) }}>{key === 'composer' ? '按作曲家' : '按时期'}</button>)}
      </div>
      <p className="score-atlas-help">点选唱片，筛选下方曲目。</p>
      {(composer || period !== 'all') && <div className="score-atlas-selections" aria-label="已选图谱筛选">
        {composer && <button type="button" aria-label={`取消筛选作曲家：${composer}`} onClick={() => onComposer(null)}>{composer}<X aria-hidden size={12} /></button>}
        {period !== 'all' && <button type="button" aria-label={`取消筛选时期：${period}`} onClick={() => onPeriod('all')}>{period}<X aria-hidden size={12} /></button>}
      </div>}
    </div>
    <div className="score-atlas-field">
      <div className="score-atlas-chart" role="group" aria-label={dimension === 'composer' ? '作曲家分布' : '时期分布'}>
        <div className="score-atlas-orbits" aria-hidden><i/><i/><i/></div>
        <div className="score-atlas-hub" role="status" aria-label={`匹配 ${matchedCount} 套曲目`}><strong>{matchedCount}</strong><span>匹配曲目</span></div>
        {nodes.map(([label, count], i) => {
          const angle = nodes.length === 1 ? -Math.PI / 5 : (Math.PI * 2 * i / nodes.length) - (nodes.length % 2 ? Math.PI / 2 : 0)
          return <button key={dimension + label} type="button" className="score-atlas-node" aria-label={`筛选${label}，${count}套曲目`}
            title={`${label} · ${count} 套`} aria-pressed={selected === label} onClick={() => pick(label)}
            style={{ left: `${50 + Math.cos(angle) * 36}%`, top: `${48 + Math.sin(angle) * 33}%`, '--disc-size': `${26 + 13 * Math.sqrt(count / largestCount)}px` } as CSSProperties}>
            <i aria-hidden className="score-atlas-disc" /><span className="score-atlas-node-name">{label}</span><small>{count} 套</small>
          </button>
        })}
      </div>
      {pageCount > 1 && <div className="score-atlas-paging" aria-label="分布图翻页">
        <button type="button" aria-label="上一组分布" disabled={!currentPage} onClick={() => setPage(currentPage - 1)}><ChevronLeft aria-hidden size={15}/></button>
        <span>{currentPage + 1} / {pageCount}</span>
        <button type="button" aria-label="下一组分布" disabled={currentPage + 1 >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight aria-hidden size={15}/></button>
      </div>}
    </div>
  </section>
}
