/* YAMNet and MediaPipe sources, license and model checksum are in README.md. */
importScripts('/practice-audio-assets/1.2.3/audio_bundle.js')

let classifier

async function initialize() {
  try {
    const files = await Audio.FilesetResolver.forAudioTasks('/practice-audio-assets/1.2.3/wasm')
    classifier = await Audio.AudioClassifier.createFromOptions(files, {
      baseOptions: { modelAssetPath: '/practice-audio/yamnet.tflite' },
      maxResults: -1,
    })
    postMessage({ type: 'ready' })
  } catch {
    postMessage({ type: 'error' })
  }
}

onmessage = ({ data }) => {
  if (!classifier) return
  try {
    const result = classifier.classify(data.samples, data.sampleRate)
    postMessage({ type: 'result', index: data.index, epoch: data.epoch, durationMs: data.samples.length / data.sampleRate * 1000, categories: result[0]?.classifications[0]?.categories ?? [] })
  } catch {
    postMessage({ type: 'error' })
  }
}

void initialize()
