import type { CSSProperties } from 'react'

const burstNotes = [
  ['♪', '-96%', '-28%'], ['♫', '-58%', '-88%'], ['♩', '7%', '-112%'], ['♪', '74%', '-72%'],
  ['♫', '108%', '10%'], ['♩', '65%', '80%'], ['♪', '-14%', '95%'], ['♫', '-86%', '57%'],
]

export function NoteBurst() {
  return <span className="module-note-burst" aria-hidden="true">
    {burstNotes.map(([note, x, y], index) => <i key={index} style={{ '--note-x': x, '--note-y': y, '--tilt': index % 2 ? '20deg' : '-18deg' } as CSSProperties}>{note}</i>)}
  </span>
}
