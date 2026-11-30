class PracticePcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Float32Array(Math.round(sampleRate * .975))
    this.used = 0
    this.index = 0
    this.epoch = 0
    this.paused = false
    this.port.onmessage = ({ data }) => {
      this.paused = data.paused
      this.epoch = data.epoch
      this.used = 0
    }
  }

  process(inputs) {
    const channels = inputs[0]
    if (this.paused || !channels?.length) return true
    for (let sample = 0; sample < channels[0].length; sample++) {
      let value = 0
      for (const channel of channels) value += channel[sample] / channels.length
      this.samples[this.used++] = value
      if (this.used === this.samples.length) {
        this.port.postMessage({ samples: this.samples, index: this.index++, epoch: this.epoch }, [this.samples.buffer])
        this.samples = new Float32Array(Math.round(sampleRate * .975))
        this.used = 0
      }
    }
    return true
  }
}

registerProcessor('practice-pcm', PracticePcmProcessor)
