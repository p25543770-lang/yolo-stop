/// <reference types="vite/client" />

import type { AppStatusSnapshot } from './update/types'

declare global {
  interface Window {
    mictuner?: {
      platform: string
      version: string
      windowAction: (action: 'minimize' | 'maximize' | 'close') => void
      getAppStatus: () => Promise<AppStatusSnapshot>
      refreshAppStatus: () => Promise<AppStatusSnapshot>
      openReleases: () => Promise<void>
      installUpdate: () => Promise<void>
      openWindowsSoundSettings: () => Promise<void>
      openBlackHoleWebsite: () => Promise<void>
      setupDiscordAudio: () => Promise<{ sinkName: string; created: boolean }>
      createVirtualChannel: () => Promise<VirtualChannelResult>
      openVirtualChannelInstaller: (installerPath: string) => Promise<string>
      onVirtualChannelProgress: (callback: (payload: { step: VirtualChannelStep }) => void) => () => void
      onAppStatus: (callback: (status: AppStatusSnapshot) => void) => () => void
    }
  }
}

export type VirtualChannelStep =
  | 'downloading'
  | 'verifying'
  | 'extracting'
  | 'installing'
  | 'checking-brew'
  | 'installing-brew'

export type VirtualChannelResult =
  | { ok: true; kind: 'linux'; sinkName: string; created: boolean }
  | { ok: true; kind: 'vbcable'; manual: false; installerPath: null; pageUrl: string }
  | { ok: false; kind: 'vbcable'; manual: true; installerPath: string; pageUrl: string; error: string }
  | { ok: true; kind: 'blackhole'; needsManual: false; pageUrl: string }
  | { ok: false; kind: 'blackhole'; needsManual: true; reason: string; pageUrl: string }
