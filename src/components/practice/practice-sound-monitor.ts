import { classifyPracticeSound, type PracticeSound, type SoundCategory } from './practice-sound'

export interface PracticeSoundMonitor { setPaused: (paused: boolean) => void; close: () => void }
interface Callbacks {
  onReady: () => void
  onSound: (sound: PracticeSound, durationMs: number) => void
  onUnavailable: () => void
}
type ClassifierMessage = { type: 'ready' | 'error' } | { type: 'result'; categories: SoundCategory[]; index: number; epoch: number; durationMs: number }

export function createPracticeSoundMonitor(context: AudioContext, stream: MediaStream, callbacks: Callbacks): PracticeSoundMonitor {
  let worker: Worker | undefined
  let source: MediaStreamAudioSourceNode | undefined
  let processor: AudioWorkletNode | undefined
  let legacyProcessor: ScriptProcessorNode | undefined
  let workletTimeout: ReturnType<typeof setTimeout> | undefined
  let closed = false
  let paused = false
  let epoch = 0
  let busy = false
  let lastIndex = -1
  const timeout = setTimeout(() => fail(), 30_000)
  const close = () => {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    clearTimeout(workletTimeout)
    worker?.terminate()
    source?.disconnect()
    if (processor) { processor.port.onmessage = null; processor.disconnect() }
    if (legacyProcessor) { legacyProcessor.onaudioprocess = null; legacyProcessor.disconnect() }
    void context.close().catch(() => {})
  }
  const fail = () => {
    if (closed) return
    close()
    callbacks.onUnavailable()
  }

  async function attach() {
    let workletLoaded = false
    try {
      await Promise.race([
        context.audioWorklet.addModule('/practice-audio/pcm-worklet.js'),
        new Promise<never>((_, reject) => { workletTimeout = setTimeout(() => reject(new Error('Worklet unavailable')), 3000) }),
      ])
      workletLoaded = true
    } catch { /* Some embedded browsers expose AudioWorklet but cannot start it. */ }
    clearTimeout(workletTimeout)
    if (closed) return
    source = context.createMediaStreamSource(stream)
    const send = (data: { samples: Float32Array<ArrayBuffer>; index: number; epoch: number }) => {
      if (closed || paused || busy || data.epoch !== epoch) return
      busy = true
      worker?.postMessage({ ...data, sampleRate: context.sampleRate }, [data.samples.buffer])
    }
    if (workletLoaded) {
      processor = new AudioWorkletNode(context, 'practice-pcm')
      processor.port.onmessage = ({ data }: MessageEvent<{ samples: Float32Array<ArrayBuffer>; index: number; epoch: number }>) => send(data)
      processor.port.postMessage({ paused, epoch })
      source.connect(processor)
      processor.connect(context.destination)
    } else {
      // Compatibility capture only. ML inference still runs in the dedicated worker.
      legacyProcessor = context.createScriptProcessor(4096, 1, 1)
      let samples = new Float32Array(Math.round(context.sampleRate * .975))
      let used = 0
      let windowEpoch = epoch
      let index = 0
      legacyProcessor.onaudioprocess = event => {
        if (paused || windowEpoch !== epoch) { used = 0; windowEpoch = epoch }
        if (paused || closed) return
        const input = event.inputBuffer.getChannelData(0)
        for (const value of input) {
          samples[used++] = value
          if (used === samples.length) {
            send({ samples, epoch, index: index++ })
            samples = new Float32Array(Math.round(context.sampleRate * .975))
            used = 0
          }
        }
      }
      source.connect(legacyProcessor)
      legacyProcessor.connect(context.destination)
    }
    // Both capture paths leave output silent and only forward PCM to the local worker.
    clearTimeout(timeout)
    callbacks.onReady()
  }

  try {
    worker = new Worker('/practice-audio/classifier-worker.js')
    worker.onerror = fail
    worker.onmessage = ({ data }: MessageEvent<ClassifierMessage>) => {
      if (closed) return
      if (data.type === 'error') { fail(); return }
      if (data.type === 'ready') {
        void attach().catch(fail)
      } else if (data.type === 'result') {
        busy = false
        if (paused || data.epoch !== epoch) return
        if (lastIndex !== -1 && data.index !== lastIndex + 1) callbacks.onSound('unknown', 0)
        lastIndex = data.index
        callbacks.onSound(classifyPracticeSound(data.categories), data.durationMs)
      }
    }
  } catch { fail() }

  return {
    close,
    setPaused(value) {
      paused = value
      epoch++
      lastIndex = -1
      processor?.port.postMessage({ paused, epoch })
    },
  }
}
