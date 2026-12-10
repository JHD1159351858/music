import { performances, searchPerformance } from '@/lib/music-performances'

export function ComposerPerformances({ name }: { name: string }) {
  const items = [...performances('', name), searchPerformance('', name)]
  return <section className="space-y-2 border-t border-border pt-3" aria-label="推荐聆听">
    <h3 className="text-sm font-medium">推荐聆听</h3>
    {items.map(item => <a className="block text-sm text-primary hover:underline" key={item.url} href={item.url} target="_blank" rel="noreferrer">{item.title}</a>)}
  </section>
}
