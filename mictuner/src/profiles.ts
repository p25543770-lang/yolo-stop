import type { ProcessingSettings } from './audio/types'
import { DEFAULT_SETTINGS } from './audio/types'

export interface Profile {
  id: string
  name: string
  description: string
  settings: ProcessingSettings
  custom?: boolean
}

export const BUILT_IN_PROFILES: Profile[] = [
  {
    id: 'voice-clean',
    name: 'Чистый голос',
    description: 'Естественная речь с мягкой коррекцией',
    settings: { ...DEFAULT_SETTINGS },
  },
  {
    id: 'stream',
    name: 'Стрим',
    description: 'Плотный голос и уверенный уровень',
    settings: {
      ...DEFAULT_SETTINGS,
      gainDb: 4,
      gateThresholdDb: -41,
      lowCutHz: 100,
      compressorThresholdDb: -23,
      compressorRatio: 3,
      eqLow: -2,
      eqBody: -1,
      eqPresence: 3,
      eqAir: 1,
    },
  },
  {
    id: 'discord-chat',
    name: 'Discord / связь',
    description: 'Разборчивая речь и умеренный гейт для чатов',
    settings: {
      ...DEFAULT_SETTINGS,
      gainDb: 4,
      gateThresholdDb: -49,
      gateAttackMs: 7,
      gateHoldMs: 220,
      gateReleaseMs: 160,
      lowCutHz: 90,
      compressorThresholdDb: -22,
      compressorRatio: 2.5,
      eqLow: -1,
      eqBody: 0,
      eqPresence: 2,
      eqAir: 0,
    },
  },
  {
    id: 'podcast',
    name: 'Подкаст',
    description: 'Близкий, ровный тембр для записи речи',
    settings: {
      ...DEFAULT_SETTINGS,
      gainDb: 5,
      gateThresholdDb: -52,
      gateHoldMs: 260,
      gateReleaseMs: 210,
      lowCutHz: 70,
      compressorThresholdDb: -24,
      compressorRatio: 3,
      compressorAttackMs: 16,
      compressorReleaseMs: 210,
      eqLow: 0,
      eqBody: 1,
      eqPresence: 2,
      eqAir: 2,
    },
  },
  {
    id: 'quiet-room',
    name: 'Тихая комната',
    description: 'Бережная настройка для близкой записи',
    settings: {
      ...DEFAULT_SETTINGS,
      gainDb: 8,
      gateThresholdDb: -51,
      lowCutHz: 70,
      compressorThresholdDb: -22,
      compressorRatio: 2,
      eqLow: 0,
      eqBody: 1,
      eqPresence: 1,
      eqAir: 0,
    },
  },
  {
    id: 'unprocessed',
    name: 'Без обработки',
    description: 'Чистый вход без эффектов',
    settings: {
      ...DEFAULT_SETTINGS,
      gainDb: 0,
      gateEnabled: false,
      lowCutEnabled: false,
      compressorEnabled: false,
      eqEnabled: false,
    },
  },
]

export const readSavedProfiles = (): Profile[] => {
  try {
    const value = localStorage.getItem('mictuner.profiles')
    if (!value) return []
    const parsed = JSON.parse(value) as Profile[]
    return Array.isArray(parsed)
      ? parsed
        .filter((profile) => profile && profile.id && profile.name && profile.settings)
        .map((profile) => ({ ...profile, settings: { ...DEFAULT_SETTINGS, ...profile.settings } }))
      : []
  } catch {
    return []
  }
}
