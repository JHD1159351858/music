'use client'

import { useState } from 'react'
import { DEFAULT_SCORE_COVER, type CoverScore } from '@/lib/score-cover'
import { cn } from '@/lib/utils'

export function ScoreCover({ score, className, priority = false }: { score: CoverScore; className?: string; priority?: boolean }) {
  const source = score.cover_url || DEFAULT_SCORE_COVER
  const [failedSource, setFailedSource] = useState<string | null>(null)
  return (
    // Covers include signed private file URLs; keep the existing authenticated file endpoint.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={failedSource === source ? DEFAULT_SCORE_COVER : source} alt={`${score.title || '曲目'}封面`} draggable={false} loading={priority ? 'eager' : 'lazy'} fetchPriority={priority ? 'high' : 'auto'} onError={() => setFailedSource(source)} className={cn('h-full w-full object-fill', className)} />
  )
}

export function ScoreHeroCover({ score }: { score: CoverScore }) {
  return <div className="repertoire-hero-image">
    <div aria-hidden="true" className="absolute inset-0 scale-105 blur-sm"><ScoreCover score={score} priority className="object-cover" /></div>
    <ScoreCover score={score} priority className="relative object-contain" />
  </div>
}
