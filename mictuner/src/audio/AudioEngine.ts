import {
  DEFAULT_CAPTURE_SETTINGS,
  DEFAULT_SETTINGS,
  DEFAULT_VOICE_SETTINGS,
  EMPTY_METER,
  type AudioInputDevice,
  type AudioMeterSnapshot,
  type AudioOutputDevice,
  type CaptureSettings,
  type ProcessingSettings,
  type VoiceSettings,
} from './types'

const dbToGain = (db: number) => Math.pow(10, db / 20)
const toDb = (amplitude: number) => (amplitude > 0.000001 ? 20 * Math.log10(amplitude) : Number.NEGATIVE_INFINITY)

function makeSaturationCurve(amount: number, samples = 1024) {
  const curve = new Float32Array(samples)
  const drive = 1 + Math.max(0, Math.min(100, amount)) * 0.22
  const normalizer = Math.tanh(drive)
  for (let index = 0; index < samples; index += 1) {
    const x = (index * 2) / (samples - 1) - 1
    curve[index] = Math.tanh(x * drive) / normalizer
  }
  return curve
}

function readLevel(data: Float32Array) {
  let squareSum = 0
  let peak = 0
  for (let i = 0; i < data.length; i += 1) {
    const sample = data[i] ?? 0
    squareSum += sample * sample
    peak = Math.max(peak, Math.abs(sample))
  }
  const rms = Math.sqrt(squareSum / Math.max(1, data.length))
  return { rmsDb: toDb(rms), peakDb: toDb(peak) }
}

export class AudioEngine {
  private context: AudioContext | null = null
  private stream: MediaStream | null = null
  private source: MediaStreamAudioSourceNode | null = null
  private inputGain: GainNode | null = null
  private inputAnalyser: AnalyserNode | null = null
  private outputAnalyser: AnalyserNode | null = null
  private gate: GainNode | null = null
  private lowCut: BiquadFilterNode | null = null
  private lowEq: BiquadFilterNode | null = null
  private bodyEq: BiquadFilterNode | null = null
  private presenceEq: BiquadFilterNode | null = null
  private airEq: BiquadFilterNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private voiceDryGain: GainNode | null = null
  private robotModulator: GainNode | null = null
  private robotOscillator: OscillatorNode | null = null
  private robotShaper: WaveShaperNode | null = null
  private robotWetGain: GainNode | null = null
  private radioHighPass: BiquadFilterNode | null = null
  private radioLowPass: BiquadFilterNode | null = null
  private radioShaper: WaveShaperNode | null = null
  private radioWetGain: GainNode | null = null
  private pitchShifter: AudioWorkletNode | null = null
  private pitchFallback: BiquadFilterNode | null = null
  private pitchWetGain: GainNode | null = null
  private telephoneHighPass: BiquadFilterNode | null = null
  private telephoneLowPass: BiquadFilterNode | null = null
  private telephoneShaper: WaveShaperNode | null = null
  private telephoneWetGain: GainNode | null = null
  private megaphoneHighPass: BiquadFilterNode | null = null
  private megaphoneLowPass: BiquadFilterNode | null = null
  private megaphonePresence: BiquadFilterNode | null = null
  private megaphoneShaper: WaveShaperNode | null = null
  private megaphoneWetGain: GainNode | null = null
  private echoDelay: DelayNode | null = null
  private echoFeedbackGain: GainNode | null = null
  private echoLowPass: BiquadFilterNode | null = null
  private echoWetGain: GainNode | null = null
  private alienModulator: GainNode | null = null
  private alienOscillator: OscillatorNode | null = null
  private alienShaper: WaveShaperNode | null = null
  private alienWetGain: GainNode | null = null
  private processedPathGain: GainNode | null = null
  private bypassPathGain: GainNode | null = null
  private bypassEnabled = false
  private outputGain: GainNode | null = null
  private monitorGain: GainNode | null = null
  private recordDestination: MediaStreamAudioDestinationNode | null = null
  private recorder: MediaRecorder | null = null
  private recordingParts: BlobPart[] = []
  private tickId: number | null = null
  private controls: ProcessingSettings = { ...DEFAULT_SETTINGS }
  private captureControls: CaptureSettings = { ...DEFAULT_CAPTURE_SETTINGS }
  private voiceControls: VoiceSettings = { ...DEFAULT_VOICE_SETTINGS }
  private gateOpen = true
  private gateHoldUntil = 0
  private meterListeners = new Set<(snapshot: AudioMeterSnapshot) => void>()
  private waveformBuffer = new Float32Array(1000)
  private waveformCursor = 0
  private latestSnapshot: AudioMeterSnapshot = EMPTY_METER

  get isConnected() {
    return this.stream !== null && this.context !== null
  }

  get isRecording() {
    return this.recorder?.state === 'recording'
  }

  get snapshot() {
    return this.latestSnapshot
  }

  subscribe(listener: (snapshot: AudioMeterSnapshot) => void) {
    this.meterListeners.add(listener)
    listener(this.latestSnapshot)
    return () => this.meterListeners.delete(listener)
  }

  async listInputDevices(): Promise<AudioInputDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter((device) => device.kind === 'audioinput')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Микрофон ${index + 1}`,
      }))
  }

  async listOutputDevices(): Promise<AudioOutputDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return []
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices
      .filter((device) => device.kind === 'audiooutput' && device.deviceId && device.deviceId !== 'default')
      .map((device, index) => ({
        deviceId: device.deviceId,
        label: device.label || `Выходное устройство ${index + 1}`,
      }))
  }

  async setOutputDevice(deviceId: string) {
    if (!this.context) throw new Error('Сначала подключите микрофон')
    const contextWithSink = this.context as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }
    if (!contextWithSink.setSinkId) {
      throw new Error('Выбор выходного устройства не поддерживается этой версией приложения')
    }
    await contextWithSink.setSinkId(deviceId)
  }

  async connect(
    deviceId: string | undefined,
    settings: ProcessingSettings,
    captureSettings: CaptureSettings = this.captureControls,
    voiceSettings: VoiceSettings = this.voiceControls,
  ) {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Доступ к микрофону недоступен в этом окружении')
    }

    await this.disconnect()
    const audio: MediaTrackConstraints = {
      echoCancellation: captureSettings.echoCancellation,
      noiseSuppression: captureSettings.noiseSuppression,
      autoGainControl: captureSettings.autoGainControl,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    }
    const stream = await navigator.mediaDevices.getUserMedia({ audio, video: false })
    const context = new AudioContext({ latencyHint: 'interactive' })
    await context.resume()

    let pitchShifter: AudioWorkletNode | null = null
    if (context.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
      try {
        const workletUrl = new URL(`${import.meta.env.BASE_URL}audio/pitch-shifter-processor.js`, window.location.href)
        await context.audioWorklet.addModule(workletUrl.href)
        pitchShifter = new AudioWorkletNode(context, 'mictune-pitch-shifter', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          channelCount: 2,
          channelCountMode: 'max',
        })
      } catch {
        // Other voice effects still work if the runtime cannot load AudioWorklet modules.
        pitchShifter = null
      }
    }

    const source = context.createMediaStreamSource(stream)
    const inputGain = context.createGain()
    const inputAnalyser = context.createAnalyser()
    const gate = context.createGain()
    const lowCut = context.createBiquadFilter()
    const lowEq = context.createBiquadFilter()
    const bodyEq = context.createBiquadFilter()
    const presenceEq = context.createBiquadFilter()
    const airEq = context.createBiquadFilter()
    const compressor = context.createDynamicsCompressor()
    const voiceDryGain = context.createGain()
    const robotModulator = context.createGain()
    const robotOscillator = context.createOscillator()
    const robotShaper = context.createWaveShaper()
    const robotWetGain = context.createGain()
    const radioHighPass = context.createBiquadFilter()
    const radioLowPass = context.createBiquadFilter()
    const radioShaper = context.createWaveShaper()
    const radioWetGain = context.createGain()
    const pitchFallback = context.createBiquadFilter()
    const pitchWetGain = context.createGain()
    const telephoneHighPass = context.createBiquadFilter()
    const telephoneLowPass = context.createBiquadFilter()
    const telephoneShaper = context.createWaveShaper()
    const telephoneWetGain = context.createGain()
    const megaphoneHighPass = context.createBiquadFilter()
    const megaphoneLowPass = context.createBiquadFilter()
    const megaphonePresence = context.createBiquadFilter()
    const megaphoneShaper = context.createWaveShaper()
    const megaphoneWetGain = context.createGain()
    const echoDelay = context.createDelay(0.8)
    const echoFeedbackGain = context.createGain()
    const echoLowPass = context.createBiquadFilter()
    const echoWetGain = context.createGain()
    const alienModulator = context.createGain()
    const alienOscillator = context.createOscillator()
    const alienShaper = context.createWaveShaper()
    const alienWetGain = context.createGain()
    const processedPathGain = context.createGain()
    const bypassPathGain = context.createGain()
    const outputGain = context.createGain()
    const outputAnalyser = context.createAnalyser()
    const monitorGain = context.createGain()
    const recordDestination = context.createMediaStreamDestination()

    monitorGain.gain.value = 0
    voiceDryGain.gain.value = 1
    robotModulator.gain.value = 0
    alienModulator.gain.value = 0
    robotWetGain.gain.value = 0
    radioWetGain.gain.value = 0
    processedPathGain.gain.value = this.bypassEnabled ? 0 : 1
    bypassPathGain.gain.value = this.bypassEnabled ? 1 : 0
    inputAnalyser.fftSize = 2048
    inputAnalyser.smoothingTimeConstant = 0.18
    outputAnalyser.fftSize = 1024
    outputAnalyser.smoothingTimeConstant = 0.45

    lowCut.type = 'highpass'
    lowEq.type = 'lowshelf'
    lowEq.frequency.value = 160
    bodyEq.type = 'peaking'
    bodyEq.frequency.value = 360
    bodyEq.Q.value = 0.8
    presenceEq.type = 'peaking'
    presenceEq.frequency.value = 3200
    presenceEq.Q.value = 0.9
    airEq.type = 'highshelf'
    airEq.frequency.value = 8500
    robotOscillator.type = 'sine'
    robotOscillator.frequency.value = voiceSettings.robotFrequencyHz
    robotShaper.curve = makeSaturationCurve(voiceSettings.robotDrive)
    robotShaper.oversample = '2x'
    radioHighPass.type = 'highpass'
    radioHighPass.frequency.value = 320
    radioLowPass.type = 'lowpass'
    radioLowPass.frequency.value = voiceSettings.radioToneHz
    radioShaper.curve = makeSaturationCurve(36)
    radioShaper.oversample = '2x'
    pitchFallback.type = 'lowshelf'
    pitchFallback.frequency.value = 180
    pitchFallback.gain.value = 4
    telephoneHighPass.type = 'highpass'
    telephoneHighPass.frequency.value = 320
    telephoneLowPass.type = 'lowpass'
    telephoneLowPass.frequency.value = voiceSettings.toneHz
    telephoneShaper.curve = makeSaturationCurve(16)
    telephoneShaper.oversample = '2x'
    megaphoneHighPass.type = 'highpass'
    megaphoneHighPass.frequency.value = 520
    megaphoneLowPass.type = 'lowpass'
    megaphoneLowPass.frequency.value = 5600
    megaphonePresence.type = 'peaking'
    megaphonePresence.frequency.value = 1450
    megaphonePresence.Q.value = 0.8
    megaphonePresence.gain.value = 8
    megaphoneShaper.curve = makeSaturationCurve(56)
    megaphoneShaper.oversample = '2x'
    echoDelay.delayTime.value = voiceSettings.echoDelayMs / 1000
    echoFeedbackGain.gain.value = 0
    echoLowPass.type = 'lowpass'
    echoLowPass.frequency.value = 4200
    pitchWetGain.gain.value = 0
    telephoneWetGain.gain.value = 0
    megaphoneWetGain.gain.value = 0
    echoWetGain.gain.value = 0
    alienWetGain.gain.value = 0
    alienOscillator.type = 'sine'
    alienOscillator.frequency.value = 38
    alienShaper.curve = makeSaturationCurve(52)
    alienShaper.oversample = '2x'

    source.connect(inputGain)
    inputGain.connect(inputAnalyser)
    inputGain.connect(gate)
    gate.connect(lowCut)
    lowCut.connect(lowEq)
    lowEq.connect(bodyEq)
    bodyEq.connect(presenceEq)
    presenceEq.connect(airEq)
    airEq.connect(compressor)
    compressor.connect(voiceDryGain)
    voiceDryGain.connect(processedPathGain)
    compressor.connect(robotModulator)
    robotOscillator.connect(robotModulator.gain)
    robotModulator.connect(robotShaper)
    robotShaper.connect(robotWetGain)
    robotWetGain.connect(processedPathGain)
    compressor.connect(radioHighPass)
    radioHighPass.connect(radioLowPass)
    radioLowPass.connect(radioShaper)
    radioShaper.connect(radioWetGain)
    radioWetGain.connect(processedPathGain)
    const pitchSource: AudioNode = pitchShifter ?? pitchFallback
    compressor.connect(pitchSource)
    pitchSource.connect(pitchWetGain)
    pitchSource.connect(alienModulator)
    alienOscillator.connect(alienModulator.gain)
    alienModulator.connect(alienShaper)
    alienShaper.connect(alienWetGain)
    pitchWetGain.connect(processedPathGain)
    alienWetGain.connect(processedPathGain)
    compressor.connect(telephoneHighPass)
    telephoneHighPass.connect(telephoneLowPass)
    telephoneLowPass.connect(telephoneShaper)
    telephoneShaper.connect(telephoneWetGain)
    telephoneWetGain.connect(processedPathGain)
    compressor.connect(megaphoneHighPass)
    megaphoneHighPass.connect(megaphoneLowPass)
    megaphoneLowPass.connect(megaphonePresence)
    megaphonePresence.connect(megaphoneShaper)
    megaphoneShaper.connect(megaphoneWetGain)
    megaphoneWetGain.connect(processedPathGain)
    compressor.connect(echoDelay)
    echoDelay.connect(echoFeedbackGain)
    echoFeedbackGain.connect(echoDelay)
    echoDelay.connect(echoLowPass)
    echoLowPass.connect(echoWetGain)
    echoWetGain.connect(processedPathGain)
    inputGain.connect(bypassPathGain)
    processedPathGain.connect(outputGain)
    bypassPathGain.connect(outputGain)
    outputGain.connect(outputAnalyser)
    outputGain.connect(monitorGain)
    monitorGain.connect(context.destination)
    outputGain.connect(recordDestination)
    robotOscillator.start()
    alienOscillator.start()

    this.context = context
    this.stream = stream
    this.source = source
    this.inputGain = inputGain
    this.inputAnalyser = inputAnalyser
    this.outputAnalyser = outputAnalyser
    this.gate = gate
    this.lowCut = lowCut
    this.lowEq = lowEq
    this.bodyEq = bodyEq
    this.presenceEq = presenceEq
    this.airEq = airEq
    this.compressor = compressor
    this.voiceDryGain = voiceDryGain
    this.robotModulator = robotModulator
    this.robotOscillator = robotOscillator
    this.robotShaper = robotShaper
    this.robotWetGain = robotWetGain
    this.radioHighPass = radioHighPass
    this.radioLowPass = radioLowPass
    this.radioShaper = radioShaper
    this.radioWetGain = radioWetGain
    this.pitchShifter = pitchShifter
    this.pitchFallback = pitchFallback
    this.pitchWetGain = pitchWetGain
    this.telephoneHighPass = telephoneHighPass
    this.telephoneLowPass = telephoneLowPass
    this.telephoneShaper = telephoneShaper
    this.telephoneWetGain = telephoneWetGain
    this.megaphoneHighPass = megaphoneHighPass
    this.megaphoneLowPass = megaphoneLowPass
    this.megaphonePresence = megaphonePresence
    this.megaphoneShaper = megaphoneShaper
    this.megaphoneWetGain = megaphoneWetGain
    this.echoDelay = echoDelay
    this.echoFeedbackGain = echoFeedbackGain
    this.echoLowPass = echoLowPass
    this.echoWetGain = echoWetGain
    this.alienModulator = alienModulator
    this.alienOscillator = alienOscillator
    this.alienShaper = alienShaper
    this.alienWetGain = alienWetGain
    this.processedPathGain = processedPathGain
    this.bypassPathGain = bypassPathGain
    this.outputGain = outputGain
    this.monitorGain = monitorGain
    this.recordDestination = recordDestination
    this.controls = { ...settings }
    this.captureControls = { ...captureSettings }
    this.voiceControls = { ...voiceSettings }
    this.gateOpen = true
    this.waveformBuffer.fill(0)
    this.waveformCursor = 0
    this.applySettings(settings)
    this.applyVoiceSettings(voiceSettings)
    this.startMeterLoop()

    return {
      deviceId: stream.getAudioTracks()[0]?.getSettings().deviceId ?? deviceId ?? '',
      label: stream.getAudioTracks()[0]?.label ?? 'Микрофон',
    }
  }

  updateSettings(settings: ProcessingSettings) {
    this.controls = { ...settings }
    this.applySettings(settings)
  }

  async updateCaptureSettings(settings: CaptureSettings) {
    const track = this.stream?.getAudioTracks()[0]
    if (track) {
      await track.applyConstraints({
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      })
    }
    this.captureControls = { ...settings }
  }

  setVoiceSettings(settings: VoiceSettings) {
    this.voiceControls = { ...settings }
    this.applyVoiceSettings(settings)
  }

  setBypass(enabled: boolean) {
    this.bypassEnabled = enabled
    if (!this.context || !this.processedPathGain || !this.bypassPathGain) return

    const now = this.context.currentTime
    this.processedPathGain.gain.cancelScheduledValues(now)
    this.bypassPathGain.gain.cancelScheduledValues(now)
    this.processedPathGain.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.018)
    this.bypassPathGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.018)
  }

  setMonitoring(enabled: boolean) {
    if (!this.monitorGain || !this.context) return
    this.monitorGain.gain.setTargetAtTime(enabled ? 0.55 : 0, this.context.currentTime, 0.025)
  }

  startRecording() {
    if (!this.recordDestination) throw new Error('Сначала подключите микрофон')
    if (typeof MediaRecorder === 'undefined') throw new Error('Запись звука недоступна в этой версии')
    if (this.isRecording) return

    const preferredType = 'audio/webm;codecs=opus'
    const options = MediaRecorder.isTypeSupported(preferredType) ? { mimeType: preferredType } : undefined
    const recorder = new MediaRecorder(this.recordDestination.stream, options)
    this.recordingParts = []
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.recordingParts.push(event.data)
    }
    recorder.start(200)
    this.recorder = recorder
  }

  stopRecording(): Promise<Blob> {
    const recorder = this.recorder
    if (!recorder || recorder.state === 'inactive') {
      return Promise.reject(new Error('Сейчас ничего не записывается'))
    }

    return new Promise((resolve, reject) => {
      recorder.onerror = () => reject(new Error('Не удалось завершить запись'))
      recorder.onstop = () => {
        const blob = new Blob(this.recordingParts, { type: recorder.mimeType || 'audio/webm' })
        this.recordingParts = []
        this.recorder = null
        resolve(blob)
      }
      recorder.stop()
    })
  }

  async disconnect() {
    if (this.tickId !== null) {
      window.clearInterval(this.tickId)
      this.tickId = null
    }

    if (this.recorder?.state === 'recording') {
      this.recorder.ondataavailable = null
      this.recorder.onstop = null
      this.recorder.stop()
    }
    this.recorder = null
    this.recordingParts = []

    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    this.source?.disconnect()
    this.source = null
    if (this.robotOscillator) {
      try { this.robotOscillator.stop() } catch { /* Oscillator may already be stopped. */ }
      this.robotOscillator = null
    }
    if (this.alienOscillator) {
      try { this.alienOscillator.stop() } catch { /* Oscillator may already be stopped. */ }
      this.alienOscillator = null
    }
    const audioContext = this.context
    this.context = null
    if (audioContext) await audioContext.close().catch(() => undefined)
    this.inputGain = null
    this.inputAnalyser = null
    this.outputAnalyser = null
    this.gate = null
    this.lowCut = null
    this.lowEq = null
    this.bodyEq = null
    this.presenceEq = null
    this.airEq = null
    this.compressor = null
    this.voiceDryGain = null
    this.robotModulator = null
    this.robotShaper = null
    this.robotWetGain = null
    this.radioHighPass = null
    this.radioLowPass = null
    this.radioShaper = null
    this.radioWetGain = null
    this.pitchShifter = null
    this.pitchFallback = null
    this.pitchWetGain = null
    this.telephoneHighPass = null
    this.telephoneLowPass = null
    this.telephoneShaper = null
    this.telephoneWetGain = null
    this.megaphoneHighPass = null
    this.megaphoneLowPass = null
    this.megaphonePresence = null
    this.megaphoneShaper = null
    this.megaphoneWetGain = null
    this.echoDelay = null
    this.echoFeedbackGain = null
    this.echoLowPass = null
    this.echoWetGain = null
    this.alienModulator = null
    this.alienShaper = null
    this.alienWetGain = null
    this.processedPathGain = null
    this.bypassPathGain = null
    this.outputGain = null
    this.monitorGain = null
    this.recordDestination = null
    this.latestSnapshot = EMPTY_METER
    this.meterListeners.forEach((listener) => listener(EMPTY_METER))
  }

  private applySettings(settings: ProcessingSettings) {
    if (!this.context) return
    const now = this.context.currentTime

    if (this.inputGain) this.inputGain.gain.setTargetAtTime(dbToGain(settings.gainDb), now, 0.02)
    if (this.lowCut) {
      this.lowCut.type = settings.lowCutEnabled ? 'highpass' : 'allpass'
      this.lowCut.frequency.setTargetAtTime(settings.lowCutHz, now, 0.025)
    }
    if (this.lowEq) this.lowEq.gain.setTargetAtTime(settings.eqEnabled ? settings.eqLow : 0, now, 0.025)
    if (this.bodyEq) this.bodyEq.gain.setTargetAtTime(settings.eqEnabled ? settings.eqBody : 0, now, 0.025)
    if (this.presenceEq) this.presenceEq.gain.setTargetAtTime(settings.eqEnabled ? settings.eqPresence : 0, now, 0.025)
    if (this.airEq) this.airEq.gain.setTargetAtTime(settings.eqEnabled ? settings.eqAir : 0, now, 0.025)
    if (this.compressor) {
      this.compressor.threshold.setTargetAtTime(settings.compressorEnabled ? settings.compressorThresholdDb : 0, now, 0.025)
      this.compressor.ratio.setTargetAtTime(settings.compressorEnabled ? settings.compressorRatio : 1, now, 0.025)
      this.compressor.knee.setTargetAtTime(settings.compressorEnabled ? settings.compressorKneeDb : 0, now, 0.025)
      this.compressor.attack.setTargetAtTime(Math.max(0.001, Math.min(0.5, settings.compressorAttackMs / 1000)), now, 0.025)
      this.compressor.release.setTargetAtTime(Math.max(0.005, Math.min(1, settings.compressorReleaseMs / 1000)), now, 0.025)
    }
    if (!settings.gateEnabled && this.gate) {
      this.gateOpen = true
      this.gate.gain.setTargetAtTime(1, now, 0.02)
    }
  }

  private applyVoiceSettings(settings: VoiceSettings) {
    if (!this.context) return
    const now = this.context.currentTime
    const mix = settings.mode === 'natural' ? 0 : Math.max(0, Math.min(1, settings.mix / 100))
    const robotMix = settings.mode === 'robot' ? mix : 0
    const radioMix = settings.mode === 'radio' ? mix : 0
    const pitchMix = settings.mode === 'deep' || settings.mode === 'chipmunk' || settings.mode === 'female' ? mix : 0
    const alienMix = settings.mode === 'alien' ? mix : 0
    const telephoneMix = settings.mode === 'telephone' ? mix : 0
    const megaphoneMix = settings.mode === 'megaphone' ? mix : 0
    const echoMix = settings.mode === 'echo' ? mix : 0
    const maxToneHz = this.context.sampleRate * 0.45
    const toneHz = Math.max(1_600, Math.min(maxToneHz, settings.toneHz))
    const pitchSemitones = Math.max(-12, Math.min(12, settings.pitchSemitones))

    this.voiceDryGain?.gain.setTargetAtTime(1 - mix, now, 0.025)
    this.robotWetGain?.gain.setTargetAtTime(robotMix, now, 0.025)
    this.radioWetGain?.gain.setTargetAtTime(radioMix, now, 0.025)
    this.pitchWetGain?.gain.setTargetAtTime(pitchMix, now, 0.025)
    this.alienWetGain?.gain.setTargetAtTime(alienMix, now, 0.025)
    this.telephoneWetGain?.gain.setTargetAtTime(telephoneMix, now, 0.025)
    this.megaphoneWetGain?.gain.setTargetAtTime(megaphoneMix, now, 0.025)
    this.echoWetGain?.gain.setTargetAtTime(echoMix, now, 0.025)

    this.robotOscillator?.frequency.setTargetAtTime(Math.max(20, Math.min(140, settings.robotFrequencyHz)), now, 0.04)
    this.alienOscillator?.frequency.setTargetAtTime(Math.max(20, Math.min(140, settings.robotFrequencyHz * 0.78)), now, 0.04)
    if (this.robotShaper) this.robotShaper.curve = makeSaturationCurve(settings.robotDrive)
    if (this.alienShaper) this.alienShaper.curve = makeSaturationCurve(Math.min(100, settings.robotDrive + 18))
    if (this.telephoneShaper) this.telephoneShaper.curve = makeSaturationCurve(12 + settings.robotDrive * 0.42)
    if (this.megaphoneShaper) this.megaphoneShaper.curve = makeSaturationCurve(settings.robotDrive)

    this.radioLowPass?.frequency.setTargetAtTime(Math.max(1_200, Math.min(maxToneHz, settings.radioToneHz)), now, 0.04)
    this.telephoneLowPass?.frequency.setTargetAtTime(Math.max(1_600, Math.min(5_000, toneHz)), now, 0.04)
    this.megaphoneLowPass?.frequency.setTargetAtTime(Math.max(2_800, Math.min(8_000, toneHz)), now, 0.04)
    this.echoLowPass?.frequency.setTargetAtTime(Math.max(1_600, Math.min(maxToneHz, toneHz)), now, 0.04)
    this.echoDelay?.delayTime.setTargetAtTime(Math.max(80, Math.min(650, settings.echoDelayMs)) / 1000, now, 0.04)
    this.echoFeedbackGain?.gain.setTargetAtTime(Math.max(0, Math.min(0.72, settings.echoFeedback / 100)), now, 0.04)
    this.pitchFallback?.gain.setTargetAtTime(Math.max(0, Math.min(9, Math.abs(pitchSemitones) * 0.55)), now, 0.04)
    if (this.pitchFallback) this.pitchFallback.type = pitchSemitones < 0 ? 'lowshelf' : 'highshelf'
    this.pitchShifter?.parameters.get('semitones')?.setTargetAtTime(pitchSemitones, now, 0.04)
  }

  private startMeterLoop() {
    if (!this.inputAnalyser || !this.outputAnalyser || !this.gate || !this.context) return
    const inputData = new Float32Array(this.inputAnalyser.fftSize)
    const outputData = new Float32Array(this.outputAnalyser.fftSize)

    this.tickId = window.setInterval(() => {
      if (!this.inputAnalyser || !this.outputAnalyser || !this.gate || !this.context) return
      this.inputAnalyser.getFloatTimeDomainData(inputData)
      this.outputAnalyser.getFloatTimeDomainData(outputData)
      const inputLevel = readLevel(inputData)
      const outputLevel = readLevel(outputData)
      const nowMs = performance.now()
      const threshold = this.controls.gateThresholdDb

      if (!this.controls.gateEnabled) {
        this.gateOpen = true
      } else if (inputLevel.rmsDb > threshold) {
        this.gateOpen = true
        this.gateHoldUntil = nowMs + this.controls.gateHoldMs
      } else if (nowMs > this.gateHoldUntil && inputLevel.rmsDb < threshold - 3) {
        this.gateOpen = false
      }

      const gateTimeConstant = Math.max(1, this.gateOpen ? this.controls.gateAttackMs : this.controls.gateReleaseMs) / 1000
      this.gate.gain.setTargetAtTime(this.gateOpen ? 1 : 0.0001, this.context.currentTime, gateTimeConstant)

      const pointCount = 20
      for (let i = 0; i < pointCount; i += 1) {
        const sampleIndex = Math.floor(i * inputData.length / pointCount)
        this.waveformBuffer[this.waveformCursor] = inputData[sampleIndex] ?? 0
        this.waveformCursor = (this.waveformCursor + 1) % this.waveformBuffer.length
      }
      const waveform = Array.from(this.waveformBuffer, (_sample, index) => this.waveformBuffer[(this.waveformCursor + index) % this.waveformBuffer.length] ?? 0)

      const snapshot: AudioMeterSnapshot = {
        waveform,
        inputDb: inputLevel.rmsDb,
        peakDb: inputLevel.peakDb,
        outputDb: outputLevel.rmsDb,
      }
      this.latestSnapshot = snapshot
      this.meterListeners.forEach((listener) => listener(snapshot))
    }, 40)
  }
}
