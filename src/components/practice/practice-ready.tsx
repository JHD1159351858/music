import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ChapterSweep } from '@/components/concert/piano-transition'
import './practice-ready.css'

export function PracticeReady({ title, composer, onStart }: { title: string; composer: string; onStart: () => void }) {
  return <><ChapterSweep /><section className="practice-ready" aria-labelledby="practice-ready-title">
    <header className="practice-ready-title">
      <h2 id="practice-ready-title" className="font-serif">{title}</h2>
      {composer && <p>{composer}</p>}
    </header>
    <div className="practice-ready-instrument">
      <div aria-hidden="true" className="practice-ready-keyboard">
        <div className="practice-ready-keys">
          {['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C5'].map((note, index) =>
            <i key={note} data-sharp={['C', 'D', 'F', 'G', 'A'].includes(note) || undefined}
              style={{ animationDelay: `${180 + index * 65}ms` }} />)}
        </div>
      </div>
      <Button type="button" className="practice-ready-start" onClick={onStart}><Play aria-hidden="true" className="size-4" />开始练琴</Button>
    </div>
    <p className="practice-ready-note">点击开始后计时。允许使用麦克风可录音并接收声音提醒。</p>
  </section></>
}
