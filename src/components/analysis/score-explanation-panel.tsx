'use client'

import { useState } from 'react'
import { ChatPanel } from '@/components/chat-panel'
import type { AnalysisResult } from '@/lib/score-analysis'
import { scoreExplanationOpening, type ExplanationResource } from '@/lib/score-explanation'
import { performances, searchPerformance } from '@/lib/music-performances'

export function ScoreExplanationPanel({ result, className }: { result: AnalysisResult; className?: string }) {
  const title = result.title?.trim() ?? ''
  const composer = result.composer?.trim() ?? ''
  const curated = title ? performances(title, composer) : []
  const [found, setFound] = useState<ExplanationResource[]>([])
  const items = new Map([...curated, ...found.filter(item => item.kind === 'video')].map(item => [item.url, item]))
  const search = searchPerformance(title, composer)
  return <div className="space-y-4">
    {title && <section className="space-y-2 rounded-xl border border-border bg-card p-4" aria-label="本曲演奏">
      <h3 className="font-serif font-semibold">本曲演奏</h3>
      {[...items.values()].map(item => <a className="block text-sm text-primary hover:underline" key={item.url} href={item.url} target="_blank" rel="noreferrer">{item.title}</a>)}
      {!items.size && <p className="text-sm text-muted-foreground">暂缺已核对的演奏版本。</p>}
      <a className="block text-sm text-primary hover:underline" href={search.url} target="_blank" rel="noreferrer">{search.title}</a>
    </section>}
    {result.historyId ? <ChatPanel
      context={{ kind: 'score-intro', historyId: result.historyId }}
      autoPrompt={scoreExplanationOpening}
      onOpeningResources={setFound}
      hideAutoPrompt
      placeholder="继续问作品、作曲家或欣赏建议…"
      className={className}
    /> : <p className="text-sm text-muted-foreground">重新打开已保存的分析，即可查看智能讲解。</p>}
  </div>
}
