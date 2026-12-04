import './piano-transition.css'

const octave = ['C', 'D', 'E', 'F', 'G', 'A', 'B', 'C5']

export function PianoTransition() {
  return <div className="piano-transition" aria-hidden="true">
    <div className="piano-transition-keys">
      {octave.map((note, index) => <i key={note} style={{ animationDelay: `${100 + index * 75}ms` }} />)}
    </div>
  </div>
}
