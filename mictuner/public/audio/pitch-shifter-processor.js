const RING_SIZE = 8192
const MAX_DELAY_SAMPLES = 4096
const TAU = Math.PI * 2

class MicTunePitchShifter extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{
      name: 'semitones',
      defaultValue: 0,
      minValue: -12,
      maxValue: 12,
      automationRate: 'k-rate',
    }]
  }

  constructor() {
    super()
    this.writeIndex = 0
    this.phase = 0
    this.buffers = [new Float32Array(RING_SIZE), new Float32Array(RING_SIZE)]
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]
    if (!output?.length) return true

    if (!input?.length) {
      for (const channel of output) channel.fill(0)
      return true
    }

    const semitones = Math.max(-12, Math.min(12, parameters.semitones[0] ?? 0))
    const pitchRatio = 2 ** (semitones / 12)
    const pitchUp = semitones > 0
    const delayRange = Math.min(MAX_DELAY_SAMPLES, RING_SIZE / 2 - 2)
    const phaseStep = semitones === 0 ? 0 : Math.min(0.25, Math.abs(1 - pitchRatio) / delayRange)
    const frameLength = output[0]?.length ?? 0

    for (let frame = 0; frame < frameLength; frame += 1) {
      for (let channelIndex = 0; channelIndex < output.length; channelIndex += 1) {
        const sourceChannel = input[Math.min(channelIndex, input.length - 1)]
        const sourceSample = sourceChannel?.[frame] ?? 0
        const ring = this.buffers[channelIndex] ?? this.buffers[0]
        ring[this.writeIndex] = sourceSample

        if (Math.abs(semitones) < 0.05) {
          output[channelIndex][frame] = sourceSample
          continue
        }

        const phaseA = this.phase
        const phaseB = phaseA >= 0.5 ? phaseA - 0.5 : phaseA + 0.5
        const delayA = (pitchUp ? 1 - phaseA : phaseA) * delayRange
        const delayB = (pitchUp ? 1 - phaseB : phaseB) * delayRange
        const weightA = 0.5 - Math.cos(phaseA * TAU) * 0.5
        const weightB = 1 - weightA
        const sampleA = this.readSample(ring, delayA)
        const sampleB = this.readSample(ring, delayB)
        output[channelIndex][frame] = sampleA * weightA + sampleB * weightB
      }

      this.writeIndex = (this.writeIndex + 1) % RING_SIZE
      this.phase += phaseStep
      if (this.phase >= 1) this.phase -= 1
    }

    return true
  }

  readSample(ring, delaySamples) {
    let position = this.writeIndex - delaySamples
    if (position < 0) position += RING_SIZE
    const indexA = Math.floor(position)
    const indexB = (indexA + 1) % RING_SIZE
    const fraction = position - indexA
    return ring[indexA] * (1 - fraction) + ring[indexB] * fraction
  }
}

registerProcessor('mictune-pitch-shifter', MicTunePitchShifter)
