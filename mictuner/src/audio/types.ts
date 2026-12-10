export interface ProcessingSettings {
  gainDb: number
  gateEnabled: boolean
  gateThresholdDb: number
  gateAttackMs: number
  gateHoldMs: number
  gateReleaseMs: number
  lowCutEnabled: boolean
  lowCutHz: number
  compressorEnabled: boolean
  compressorThresholdDb: number
  compressorRatio: number
  compressorKneeDb: number
  compressorAttackMs: number
  compressorReleaseMs: number
  eqEnabled: boolean
  eqLow: number
  eqBody: number
  eqPresence: number
  eqAir: number
}

export interface CaptureSettings {
  noiseSuppression: boolean
  echoCancellation: boolean
  autoGainControl: boolean
}

export const VOICE_EFFECT_MODES = [
  'natural',
  'female',
  'robot',
  'radio',
  'deep',
  'chipmunk',
  'alien',
  'telephone',
  'megaphone',
  'echo',
] as const

export type VoiceEffectMode = typeof VOICE_EFFECT_MODES[number]

export interface VoiceSettings {
  mode: VoiceEffectMode
  mix: number
  robotFrequencyHz: number
  robotDrive: number
  radioToneHz: number
  pitchSemitones: number
  toneHz: number
  echoDelayMs: number
  echoFeedback: number
}

export interface AudioInputDevice {
  deviceId: string
  label: string
}

export interface AudioOutputDevice {
  deviceId: string
  label: string
}

export interface AudioMeterSnapshot {
  waveform: number[]
  inputDb: number
  peakDb: number
  outputDb: number
}

export const DEFAULT_SETTINGS: ProcessingSettings = {
  gainDb: 6,
  gateEnabled: true,
  gateThresholdDb: -44,
  gateAttackMs: 8,
  gateHoldMs: 160,
  gateReleaseMs: 120,
  lowCutEnabled: true,
  lowCutHz: 80,
  compressorEnabled: true,
  compressorThresholdDb: -20,
  compressorRatio: 2.5,
  compressorKneeDb: 12,
  compressorAttackMs: 12,
  compressorReleaseMs: 180,
  eqEnabled: true,
  eqLow: -1,
  eqBody: -1,
  eqPresence: 2,
  eqAir: 1,
}

export const DEFAULT_CAPTURE_SETTINGS: CaptureSettings = {
  noiseSuppression: false,
  echoCancellation: false,
  autoGainControl: false,
}

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  mode: 'natural',
  mix: 78,
  robotFrequencyHz: 48,
  robotDrive: 28,
  radioToneHz: 2800,
  pitchSemitones: -5,
  toneHz: 3400,
  echoDelayMs: 280,
  echoFeedback: 28,
}

export const EMPTY_METER: AudioMeterSnapshot = {
  waveform: Array.from({ length: 128 }, () => 0),
  inputDb: Number.NEGATIVE_INFINITY,
  peakDb: Number.NEGATIVE_INFINITY,
  outputDb: Number.NEGATIVE_INFINITY,
}
