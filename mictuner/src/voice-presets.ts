import { normalizeVoiceSettings } from './audio/voice-settings'
import type { VoiceSettings } from './audio/types'

export interface SavedVoicePreset {
  id: string
  name: string
  settings: VoiceSettings
  createdAt: number
}

export function readSavedVoicePresets(): SavedVoicePreset[] {
  try {
    const saved = localStorage.getItem('mictuner.voice-presets')
    if (!saved) return []
    const parsed: unknown = JSON.parse(saved)
    if (!Array.isArray(parsed)) return []

    return parsed
      .filter((preset): preset is Record<string, unknown> => (
        typeof preset === 'object'
        && preset !== null
        && typeof preset.id === 'string'
        && typeof preset.name === 'string'
        && preset.name.trim().length > 0
        && typeof preset.settings === 'object'
        && preset.settings !== null
      ))
      .map((preset) => ({
        id: preset.id as string,
        name: (preset.name as string).trim().slice(0, 32),
        settings: normalizeVoiceSettings(preset.settings),
        createdAt: typeof preset.createdAt === 'number' && Number.isFinite(preset.createdAt) ? preset.createdAt : 0,
      }))
  } catch {
    return []
  }
}
