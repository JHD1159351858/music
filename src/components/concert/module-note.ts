const scale = [261.63, 293.66, 329.63, 349.23, 392, 440, 493.88]
// Upper strings decay first, leaving the fundamental to ring.
const partials = [
  { ratio: 1, gain: .105, decay: .82 },
  { ratio: 2.002, gain: .048, decay: .43 },
  { ratio: 3.005, gain: .026, decay: .24 },
  { ratio: 4.009, gain: .012, decay: .13 },
]
let piano: AudioContext | undefined

export async function playModuleNote(index: number) {
  const frequency = scale[index]
  if (!frequency || typeof window === 'undefined' || document.documentElement.dataset.motion === 'paused' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  try {
    if (!piano || piano.state === 'closed') piano = new AudioContext()
    if (piano.state !== 'running') await piano.resume()
    const now = piano.currentTime
    for (const { ratio, gain, decay } of partials) {
      const string = piano.createOscillator()
      const envelope = piano.createGain()
      string.frequency.value = frequency * ratio
      envelope.gain.setValueAtTime(.0001, now)
      envelope.gain.exponentialRampToValueAtTime(gain, now + .009)
      envelope.gain.exponentialRampToValueAtTime(.0001, now + decay)
      string.connect(envelope).connect(piano.destination)
      string.onended = () => { string.disconnect(); envelope.disconnect() }
      string.start(now)
      string.stop(now + decay + .01)
    }
  } catch { /* The module still opens when the browser cannot play a note. */ }
}
