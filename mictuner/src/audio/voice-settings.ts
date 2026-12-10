import {
  DEFAULT_VOICE_SETTINGS,
  VOICE_EFFECT_MODES,
  type VoiceEffectMode,
  type VoiceSettings,
} from './types'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const boundedNumber = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback

export function normalizeVoiceSettings(value: unknown): VoiceSettings {
  const parsed = isRecord(value) ? value : {}
  const mode = VOICE_EFFECT_MODES.includes(parsed.mode as VoiceEffectMode)
    ? parsed.mode as VoiceEffectMode
    : DEFAULT_VOICE_SETTINGS.mode

  return {
    mode,
    mix: boundedNumber(parsed.mix, 0, 100, DEFAULT_VOICE_SETTINGS.mix),
    robotFrequencyHz: boundedNumber(parsed.robotFrequencyHz, 20, 140, DEFAULT_VOICE_SETTINGS.robotFrequencyHz),
    robotDrive: boundedNumber(parsed.robotDrive, 0, 100, DEFAULT_VOICE_SETTINGS.robotDrive),
    radioToneHz: boundedNumber(parsed.radioToneHz, 1_200, 9_000, DEFAULT_VOICE_SETTINGS.radioToneHz),
    pitchSemitones: boundedNumber(parsed.pitchSemitones, -12, 12, DEFAULT_VOICE_SETTINGS.pitchSemitones),
    toneHz: boundedNumber(parsed.toneHz, 1_600, 9_000, DEFAULT_VOICE_SETTINGS.toneHz),
    echoDelayMs: boundedNumber(parsed.echoDelayMs, 80, 650, DEFAULT_VOICE_SETTINGS.echoDelayMs),
    echoFeedback: boundedNumber(parsed.echoFeedback, 0, 72, DEFAULT_VOICE_SETTINGS.echoFeedback),
  }
}
