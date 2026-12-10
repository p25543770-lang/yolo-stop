import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, CircleAlert, X } from 'lucide-react'
import {
  AudioEngine,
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
} from './audio'
import { normalizeVoiceSettings } from './audio/voice-settings'
import { isVirtualCablePlaybackDevice } from './audio/device-routing.mjs'
import { readSavedVoicePresets, type SavedVoicePreset } from './voice-presets'
import Sidebar from './components/Sidebar'
import TitleBar from './components/TitleBar'
import type { LinuxDiscordRouteState, VirtualChannelState } from './components/DiscordSetupGuide'
import ProfilesPage from './pages/ProfilesPage'
import SettingsPage from './pages/SettingsPage'
import StudioPage from './pages/StudioPage'
import VoicePage from './pages/VoicePage'
import { BUILT_IN_PROFILES, readSavedProfiles, type Profile } from './profiles'
import { readAppTheme, type AppTheme } from './theme'
import type { AppStatusSnapshot } from './update/types'

type AppView = 'studio' | 'voices' | 'profiles' | 'settings'
type ToastState = { id: number; message: string; kind: 'success' | 'error' | 'info' }
type SettingsHistory = { past: ProcessingSettings[]; future: ProcessingSettings[] }
const HISTORY_LIMIT = 50

const compactLabel = (label: string) => label.toLowerCase().replace(/[^a-z0-9]/g, '')

function initialAppStatus(): AppStatusSnapshot {
  const hasDesktopBridge = Boolean(window.mictuner)
  return {
    update: {
      phase: hasDesktopBridge ? 'idle' : 'not-installed',
      currentVersion: window.mictuner?.version ?? '1.6.0',
      latestVersion: null,
      progress: null,
      checkedAt: null,
      error: null,
    },
    repository: {
      phase: hasDesktopBridge ? 'checking' : 'error',
      latestRelease: null,
      checkedAt: null,
      error: hasDesktopBridge ? null : 'Проверка GitHub доступна только в настольном приложении.',
    },
  }
}

const copySettings = (settings: ProcessingSettings): ProcessingSettings => ({ ...settings })
const areSettingsEqual = (left: ProcessingSettings, right: ProcessingSettings) =>
  (Object.keys(left) as (keyof ProcessingSettings)[]).every((key) => left[key] === right[key])

function readSettings(): ProcessingSettings {
  try {
    const saved = localStorage.getItem('mictuner.settings')
    return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : { ...DEFAULT_SETTINGS }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function readCaptureSettings(): CaptureSettings {
  try {
    const saved = localStorage.getItem('mictuner.capture-settings')
    if (!saved) return { ...DEFAULT_CAPTURE_SETTINGS }
    const parsed = JSON.parse(saved) as Partial<CaptureSettings>
    return {
      noiseSuppression: typeof parsed.noiseSuppression === 'boolean' ? parsed.noiseSuppression : DEFAULT_CAPTURE_SETTINGS.noiseSuppression,
      echoCancellation: typeof parsed.echoCancellation === 'boolean' ? parsed.echoCancellation : DEFAULT_CAPTURE_SETTINGS.echoCancellation,
      autoGainControl: typeof parsed.autoGainControl === 'boolean' ? parsed.autoGainControl : DEFAULT_CAPTURE_SETTINGS.autoGainControl,
    }
  } catch {
    return { ...DEFAULT_CAPTURE_SETTINGS }
  }
}

function readVoiceSettings(): VoiceSettings {
  try {
    const saved = localStorage.getItem('mictuner.voice-settings')
    return saved ? normalizeVoiceSettings(JSON.parse(saved)) : { ...DEFAULT_VOICE_SETTINGS }
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS }
  }
}

function readSelectedProfile() {
  try {
    const saved = localStorage.getItem('mictuner.selected-profile')
    return saved || 'voice-clean'
  } catch {
    return 'voice-clean'
  }
}

function readSelectedOutputDevice() {
  try {
    return localStorage.getItem('mictuner.output-device') || ''
  } catch {
    return ''
  }
}

function audioErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') return 'Нет разрешения на микрофон. Проверьте доступ в настройках системы.'
    if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') return 'Не найдено доступное устройство ввода.'
    if (error.name === 'NotReadableError' || error.name === 'TrackStartError') return 'Микрофон занят другим приложением или недоступен.'
  }
  return error instanceof Error ? error.message : 'Не удалось подключить микрофон'
}

export default function App() {
  const engine = useMemo(() => new AudioEngine(), [])
  const [view, setView] = useState<AppView>('studio')
  const [settings, setSettings] = useState<ProcessingSettings>(readSettings)
  const [captureSettings, setCaptureSettings] = useState<CaptureSettings>(readCaptureSettings)
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(readVoiceSettings)
  const settingsRef = useRef(settings)
  const [history, setHistory] = useState<SettingsHistory>({ past: [], future: [] })
  const historyRef = useRef(history)
  const lastEditRef = useRef<{ key: string; at: number } | null>(null)
  const [profiles, setProfiles] = useState<Profile[]>(readSavedProfiles)
  const [voicePresets, setVoicePresets] = useState<SavedVoicePreset[]>(readSavedVoicePresets)
  const [selectedProfileId, setSelectedProfileId] = useState(readSelectedProfile)
  const [theme, setTheme] = useState<AppTheme>(readAppTheme)
  const [devices, setDevices] = useState<AudioInputDevice[]>([])
  const [outputDevices, setOutputDevices] = useState<AudioOutputDevice[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [selectedOutputDeviceId, setSelectedOutputDeviceId] = useState(readSelectedOutputDevice)
  const [linuxDiscordRoute, setLinuxDiscordRoute] = useState<LinuxDiscordRouteState>({ phase: 'idle', sinkName: null, error: null })
  const [virtualChannel, setVirtualChannel] = useState<VirtualChannelState>({ phase: 'idle', step: null, error: null, installerPath: null })
  const [activeDeviceName, setActiveDeviceName] = useState('')
  const [connected, setConnected] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [monitoring, setMonitoring] = useState(false)
  const [processingBypassed, setProcessingBypassed] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [recordingUrl, setRecordingUrl] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<AudioMeterSnapshot>(EMPTY_METER)
  const [toast, setToast] = useState<ToastState | null>(null)
  const [appStatus, setAppStatus] = useState<AppStatusSnapshot>(initialAppStatus)
  const [statusRefreshing, setStatusRefreshing] = useState(false)
  const toastId = useRef(0)
  const recordingStartedAt = useRef(0)
  const allProfiles = useMemo(() => [...BUILT_IN_PROFILES, ...profiles], [profiles])

  const showToast = useCallback((message: string, kind: ToastState['kind'] = 'info') => {
    const id = ++toastId.current
    setToast({ id, message, kind })
    window.setTimeout(() => setToast((current) => current?.id === id ? null : current), 3800)
  }, [])

  const commitSettings = useCallback((nextSettings: ProcessingSettings, actionKey?: string) => {
    const currentSettings = settingsRef.current
    if (areSettingsEqual(currentSettings, nextSettings)) return

    const currentHistory = historyRef.current
    const now = Date.now()
    const previousEdit = lastEditRef.current
    const coalesce = Boolean(actionKey && previousEdit?.key === actionKey && now - previousEdit.at < 700)
    const updatedHistory: SettingsHistory = {
      past: coalesce ? currentHistory.past : [...currentHistory.past, copySettings(currentSettings)].slice(-HISTORY_LIMIT),
      future: [],
    }
    const updatedSettings = copySettings(nextSettings)

    settingsRef.current = updatedSettings
    historyRef.current = updatedHistory
    lastEditRef.current = actionKey ? { key: actionKey, at: now } : null
    setSettings(updatedSettings)
    setHistory(updatedHistory)
  }, [])

  const refreshDevices = useCallback(async () => {
    const [availableInputs, availableOutputs] = await Promise.all([
      engine.listInputDevices().catch(() => []),
      engine.listOutputDevices().catch(() => []),
    ])
    setDevices(availableInputs)
    setOutputDevices(availableOutputs)
    return availableInputs
  }, [engine])

  useEffect(() => {
    const unsubscribe = engine.subscribe(setSnapshot)
    void refreshDevices()
    const mediaDevices = navigator.mediaDevices
    const onDeviceChange = () => { void refreshDevices() }
    mediaDevices?.addEventListener?.('devicechange', onDeviceChange)
    return () => {
      unsubscribe()
      mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
      void engine.disconnect()
    }
  }, [engine, refreshDevices])

  useEffect(() => {
    const bridge = window.mictuner
    if (!bridge) return

    let active = true
    const unsubscribe = bridge.onAppStatus((status) => {
      if (active) setAppStatus(status)
    })
    void bridge.getAppStatus()
      .then((status) => { if (active) setAppStatus(status) })
      .catch(() => {
        if (!active) return
        setAppStatus((current) => ({
          update: {
            ...current.update,
            phase: 'error',
            error: 'Не удалось получить статус автообновления.',
          },
          repository: {
            ...current.repository,
            phase: 'error',
            error: 'Не удалось получить статус GitHub. Нажмите «Проверить сейчас».',
          },
        }))
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    const bridge = window.mictuner
    if (!bridge?.onVirtualChannelProgress) return
    const unsubscribe = bridge.onVirtualChannelProgress(({ step }) => {
      setVirtualChannel((current) => (current.phase === 'working' ? { ...current, step } : current))
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('mictuner.settings', JSON.stringify(settings))
      localStorage.setItem('mictuner.selected-profile', selectedProfileId)
    } catch {
      // Storage is optional; audio controls remain available for this session.
    }
    engine.updateSettings(settings)
  }, [engine, settings, selectedProfileId])

  useEffect(() => {
    try { localStorage.setItem('mictuner.capture-settings', JSON.stringify(captureSettings)) } catch { /* Capture choices remain active for this session. */ }
  }, [captureSettings])

  useEffect(() => {
    try { localStorage.setItem('mictuner.voice-settings', JSON.stringify(voiceSettings)) } catch { /* Voice choices remain active for this session. */ }
    engine.setVoiceSettings(voiceSettings)
  }, [engine, voiceSettings])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme === 'light' ? 'light' : 'dark'
    try { localStorage.setItem('mictuner.theme', theme) } catch { /* Theme still applies for this session. */ }
  }, [theme])

  useEffect(() => {
    if (!recording) return
    const timer = window.setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - recordingStartedAt.current) / 1000))
    }, 250)
    return () => window.clearInterval(timer)
  }, [recording])

  useEffect(() => {
    return () => {
      if (recordingUrl) URL.revokeObjectURL(recordingUrl)
    }
  }, [recordingUrl])

  const updateSettings = useCallback((next: ProcessingSettings) => {
    commitSettings(next)
    setSelectedProfileId('custom')
  }, [commitSettings])

  const updateOneSetting = useCallback(<K extends keyof ProcessingSettings>(key: K, value: ProcessingSettings[K]) => {
    commitSettings({ ...settingsRef.current, [key]: value }, `setting:${key}`)
    setSelectedProfileId('custom')
  }, [commitSettings])

  const autoLevelInput = useCallback(() => {
    if (!connected || !Number.isFinite(snapshot.peakDb)) {
      showToast('Скажите фразу, чтобы измерить уровень микрофона', 'info')
      return
    }
    const adjustment = Math.round(-12 - snapshot.peakDb)
    const nextGain = Math.max(0, Math.min(24, settingsRef.current.gainDb + adjustment))
    updateOneSetting('gainDb', nextGain)
    showToast(`Автоуровень выставлен: +${nextGain} dB · цель около −12 dBFS`, 'success')
  }, [connected, snapshot.peakDb, showToast, updateOneSetting])

  const updateVoiceSettings = useCallback((next: VoiceSettings) => {
    setVoiceSettings(next)
    engine.setVoiceSettings(next)
  }, [engine])

  const updateVoiceSetting = useCallback(<K extends keyof VoiceSettings>(key: K, value: VoiceSettings[K]) => {
    const next = { ...voiceSettings, [key]: value }
    setVoiceSettings(next)
    engine.setVoiceSettings(next)
  }, [engine, voiceSettings])

  const saveVoicePreset = useCallback((name: string) => {
    const preset: SavedVoicePreset = {
      id: `voice-${Date.now()}`,
      name: name.trim().slice(0, 32),
      settings: { ...voiceSettings },
      createdAt: Date.now(),
    }
    setVoicePresets((current) => {
      const updated = [...current, preset]
      try { localStorage.setItem('mictuner.voice-presets', JSON.stringify(updated)) } catch { /* Keep the preset for this session. */ }
      return updated
    })
    showToast(`Голос «${preset.name}» сохранён`, 'success')
  }, [showToast, voiceSettings])

  const applyVoicePreset = useCallback((preset: SavedVoicePreset) => {
    updateVoiceSettings(preset.settings)
    showToast(`Пресет «${preset.name}» применён`, 'success')
  }, [showToast, updateVoiceSettings])

  const deleteVoicePreset = useCallback((id: string) => {
    setVoicePresets((current) => {
      const updated = current.filter((preset) => preset.id !== id)
      try { localStorage.setItem('mictuner.voice-presets', JSON.stringify(updated)) } catch { /* Session copy remains in state. */ }
      return updated
    })
    showToast('Голосовой пресет удалён', 'info')
  }, [showToast])

  const updateCaptureSetting = useCallback(async <K extends keyof CaptureSettings>(key: K, value: CaptureSettings[K]) => {
    const next = { ...captureSettings, [key]: value }
    try {
      await engine.updateCaptureSettings(next)
      setCaptureSettings(next)
      showToast(engine.isConnected ? 'Обработка входа обновлена' : 'Параметры применятся при подключении микрофона', engine.isConnected ? 'success' : 'info')
    } catch (error) {
      const reason = error instanceof Error ? `: ${error.message}` : ''
      showToast(`Не удалось применить настройку входа${reason}`, 'error')
    }
  }, [captureSettings, engine, showToast])

  const applyProfile = useCallback((profile: Profile) => {
    commitSettings(profile.settings)
    setSelectedProfileId(profile.id)
    showToast(`Профиль «${profile.name}» применён`, 'success')
  }, [commitSettings, showToast])

  const undo = useCallback(() => {
    const currentHistory = historyRef.current
    const previous = currentHistory.past.at(-1)
    if (!previous) return
    const restored = copySettings(previous)
    const updatedHistory: SettingsHistory = {
      past: currentHistory.past.slice(0, -1),
      future: [copySettings(settingsRef.current), ...currentHistory.future].slice(0, HISTORY_LIMIT),
    }
    settingsRef.current = restored
    historyRef.current = updatedHistory
    lastEditRef.current = null
    setSettings(restored)
    setHistory(updatedHistory)
    const matchingProfile = allProfiles.find((profile) => areSettingsEqual(profile.settings, restored))
    setSelectedProfileId(matchingProfile?.id ?? 'custom')
  }, [allProfiles])

  const redo = useCallback(() => {
    const currentHistory = historyRef.current
    const next = currentHistory.future[0]
    if (!next) return
    const restored = copySettings(next)
    const updatedHistory: SettingsHistory = {
      past: [...currentHistory.past, copySettings(settingsRef.current)].slice(-HISTORY_LIMIT),
      future: currentHistory.future.slice(1),
    }
    settingsRef.current = restored
    historyRef.current = updatedHistory
    lastEditRef.current = null
    setSettings(restored)
    setHistory(updatedHistory)
    const matchingProfile = allProfiles.find((profile) => areSettingsEqual(profile.settings, restored))
    setSelectedProfileId(matchingProfile?.id ?? 'custom')
  }, [allProfiles])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.repeat) return
      const target = event.target
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type !== 'range') || (target instanceof HTMLElement && target.isContentEditable)) return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'y') {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [redo, undo])

  const saveProfile = useCallback((name: string) => {
    const profile: Profile = {
      id: `saved-${Date.now()}`,
      name,
      description: 'Сохранённые параметры сигнальной цепи',
      settings: { ...settings },
      custom: true,
    }
    setProfiles((current) => {
      const updated = [...current, profile]
      try { localStorage.setItem('mictuner.profiles', JSON.stringify(updated)) } catch { /* Session copy remains in state. */ }
      return updated
    })
    setSelectedProfileId(profile.id)
    showToast(`Профиль «${name}» сохранён`, 'success')
  }, [settings, showToast])

  const deleteProfile = useCallback((id: string) => {
    setProfiles((current) => {
      const updated = current.filter((profile) => profile.id !== id)
      try { localStorage.setItem('mictuner.profiles', JSON.stringify(updated)) } catch { /* Session copy remains in state. */ }
      return updated
    })
    setSelectedProfileId((current) => current === id ? 'custom' : current)
    showToast('Сохранённый профиль удалён', 'info')
  }, [showToast])

  const refreshSystemStatus = useCallback(async () => {
    const bridge = window.mictuner
    if (!bridge) return
    setStatusRefreshing(true)
    try {
      setAppStatus(await bridge.refreshAppStatus())
    } catch {
      setAppStatus((current) => ({
        update: {
          ...current.update,
          phase: 'error',
          error: 'Не удалось проверить обновления. Повторите попытку позже.',
        },
        repository: {
          ...current.repository,
          phase: 'error',
          error: 'Не удалось обновить статус. Проверьте интернет и повторите попытку.',
        },
      }))
      showToast('Не удалось проверить обновления', 'error')
    } finally {
      setStatusRefreshing(false)
    }
  }, [showToast])

  const openReleases = useCallback(() => {
    void window.mictuner?.openReleases().catch(() => showToast('Не удалось открыть страницу релизов', 'error'))
  }, [showToast])

  const installDownloadedUpdate = useCallback(() => {
    void window.mictuner?.installUpdate().catch(() => showToast('Не удалось запустить установку обновления', 'error'))
  }, [showToast])

  const openWindowsSoundSettings = useCallback(() => {
    void window.mictuner?.openWindowsSoundSettings().catch(() => showToast('Не удалось открыть параметры звука Windows', 'error'))
  }, [showToast])

  const openBlackHoleWebsite = useCallback(() => {
    void window.mictuner?.openBlackHoleWebsite().catch(() => showToast('Не удалось открыть сайт BlackHole', 'error'))
  }, [showToast])

  const connectToDevice = useCallback(async (deviceId: string) => {
    if (connecting) return
    setConnecting(true)
    try {
      const result = await engine.connect(deviceId || undefined, settings, captureSettings, voiceSettings)
      let outputRoutingError = ''
      if (selectedOutputDeviceId) {
        try {
          await engine.setOutputDevice(selectedOutputDeviceId)
        } catch (error) {
          outputRoutingError = error instanceof Error ? error.message : 'Не удалось выбрать выходное устройство'
          setSelectedOutputDeviceId('')
          try { localStorage.setItem('mictuner.output-device', '') } catch { /* Keep routing available for this session. */ }
        }
      }
      if (monitoring) engine.setMonitoring(true)
      setConnected(true)
      setActiveDeviceName(result.label)
      if (result.deviceId) setSelectedDeviceId(result.deviceId)
      const refreshed = await refreshDevices()
      if (result.deviceId && !refreshed.some((device) => device.deviceId === result.deviceId)) {
        setDevices((current) => [{ deviceId: result.deviceId, label: result.label }, ...current])
      }
      showToast(outputRoutingError || `${result.label} подключён`, outputRoutingError ? 'error' : 'success')
    } catch (error) {
      setConnected(false)
      setMonitoring(false)
      setActiveDeviceName('')
      showToast(audioErrorMessage(error), 'error')
    } finally {
      setConnecting(false)
    }
  }, [captureSettings, connecting, engine, monitoring, refreshDevices, selectedOutputDeviceId, settings, showToast, voiceSettings])

  const toggleConnection = useCallback(async () => {
    if (connecting) return
    if (connected) {
      if (engine.isRecording) {
        try {
          const blob = await engine.stopRecording()
          setRecordingUrl(URL.createObjectURL(blob))
        } catch {
          // The microphone will still disconnect if the test recording did not finalize.
        }
        setRecording(false)
        setRecordingSeconds(0)
      }
      await engine.disconnect()
      setConnected(false)
      setMonitoring(false)
      setActiveDeviceName('')
      showToast('Микрофон отключён', 'info')
      return
    }
    await connectToDevice(selectedDeviceId)
  }, [connected, connecting, connectToDevice, engine, selectedDeviceId, showToast])

  const selectDevice = useCallback(async (deviceId: string) => {
    setSelectedDeviceId(deviceId)
    if (!connected) return
    if (engine.isRecording) {
      showToast('Сначала остановите тестовую запись', 'info')
      return
    }
    await connectToDevice(deviceId)
  }, [connected, connectToDevice, engine, showToast])

  const selectOutputDevice = useCallback(async (deviceId: string) => {
    const wasConnected = engine.isConnected
    try {
      if (wasConnected) await engine.setOutputDevice(deviceId)
      setSelectedOutputDeviceId(deviceId)
      try { localStorage.setItem('mictuner.output-device', deviceId) } catch { /* Device selection remains active for this session. */ }
      const label = outputDevices.find((device) => device.deviceId === deviceId)?.label ?? 'Системный выход'
      showToast(
        wasConnected ? `Выходной сигнал направлен: ${label}` : `Выход «${label}» будет применён после подключения микрофона`,
        wasConnected ? 'success' : 'info',
      )
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Не удалось выбрать выходное устройство', 'error')
    }
  }, [engine, outputDevices, showToast])

  // Polls the device list until a freshly created route shows up, then selects
  // it as the output destination of the processed signal.
  const selectCreatedRouteOutput = useCallback(async (
    matchLabel: (label: string) => boolean,
    attempts = 8,
  ) => {
    let availableInputs: AudioInputDevice[] = []
    let availableOutputs: AudioOutputDevice[] = []
    let routeOutput: AudioOutputDevice | undefined

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const [inputs, outputs] = await Promise.all([
        engine.listInputDevices(),
        engine.listOutputDevices(),
      ])
      availableInputs = inputs
      availableOutputs = outputs
      routeOutput = outputs.find((device) => matchLabel(device.label))
      if (routeOutput) break
      if (attempt < attempts - 1) await new Promise((resolve) => window.setTimeout(resolve, 250))
    }

    if (!routeOutput) return null

    setDevices(availableInputs)
    setOutputDevices(availableOutputs)
    if (engine.isConnected) await engine.setOutputDevice(routeOutput.deviceId)
    setSelectedOutputDeviceId(routeOutput.deviceId)
    try { localStorage.setItem('mictuner.output-device', routeOutput.deviceId) } catch { /* Keep the route for this session. */ }
    return routeOutput
  }, [engine])

  const prepareLinuxDiscordRoute = useCallback(async () => {
    const setupAudio = window.mictuner?.setupDiscordAudio
    if (!setupAudio) {
      showToast('Автонастройка звука доступна в установленной версии MicTune для Linux', 'error')
      return
    }

    setLinuxDiscordRoute({ phase: 'creating', sinkName: null, error: null })
    try {
      const result = await setupAudio()
      const routeOutput = await selectCreatedRouteOutput((label) => compactLabel(label).includes('mictunediscord'))
      if (!routeOutput) {
        throw new Error('Маршрут создан, но MicTune пока не видит его в списке выходов. Нажмите «Обновить устройства» и попробуйте снова.')
      }
      setLinuxDiscordRoute({ phase: 'ready', sinkName: routeOutput.label, error: null })
      showToast(`${result.sinkName} готов — теперь выберите его monitor-вход в Discord`, 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось настроить звук Linux.'
      setLinuxDiscordRoute({ phase: 'error', sinkName: null, error: message })
      showToast(message, 'error')
    }
  }, [selectCreatedRouteOutput, showToast])

  // Creates the virtual audio route for the current OS and points MicTune at it.
  const createVirtualChannel = useCallback(async () => {
    const bridge = window.mictuner
    if (!bridge?.createVirtualChannel) {
      showToast('Создание виртуального канала доступно в установленной версии MicTune', 'error')
      return
    }

    setVirtualChannel({ phase: 'working', step: null, error: null, installerPath: null })
    try {
      const result = await bridge.createVirtualChannel()

      if (result.kind === 'vbcable' && !result.ok) {
        setVirtualChannel({ phase: 'manual', step: null, error: result.error, installerPath: result.installerPath })
        showToast(result.error, 'error')
        return
      }
      if (result.kind === 'blackhole' && !result.ok) {
        setVirtualChannel({ phase: 'error', step: null, error: result.reason, installerPath: null })
        showToast(result.reason, 'error')
        return
      }

      const matchLabel = result.kind === 'vbcable'
        ? (label: string) => isVirtualCablePlaybackDevice(label)
        : result.kind === 'blackhole'
          ? (label: string) => /blackhole|loopback/i.test(label)
          : (label: string) => compactLabel(label).includes('mictunediscord')
      const routeOutput = await selectCreatedRouteOutput(matchLabel, result.kind === 'vbcable' ? 16 : 8)

      if (result.kind === 'linux') {
        if (!routeOutput) {
          throw new Error('Маршрут создан, но MicTune не видит его. Нажмите «Обновить устройства» и повторите попытку.')
        }
        setLinuxDiscordRoute({ phase: 'ready', sinkName: routeOutput.label, error: null })
        setVirtualChannel({ phase: 'ready', step: null, error: null, installerPath: null })
        showToast(`${routeOutput.label} готов — выберите его monitor-вход в Discord`, 'success')
        return
      }

      if (result.kind === 'vbcable') {
        if (!routeOutput) {
          const message = 'Установка завершена, но CABLE Input ещё не появился. Нажмите «Обновить устройства»; при необходимости перезагрузите компьютер.'
          setVirtualChannel({ phase: 'error', step: null, error: message, installerPath: null })
          showToast(message, 'error')
          return
        }
        setVirtualChannel({ phase: 'ready', step: null, error: null, installerPath: null })
        showToast(`Виртуальный канал готов: ${routeOutput.label} — в Discord выберите CABLE Output`, 'success')
        return
      }

      if (!routeOutput) {
        const message = 'BlackHole установлен, но устройство не появилось. Нажмите «Обновить устройства» и при необходимости перезапустите MicTune.'
        setVirtualChannel({ phase: 'error', step: null, error: message, installerPath: null })
        showToast(message, 'error')
        return
      }
      setVirtualChannel({ phase: 'ready', step: null, error: null, installerPath: null })
      showToast(`BlackHole готов: ${routeOutput.label} — выберите его как вход Discord`, 'success')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось создать виртуальный канал'
      setVirtualChannel({ phase: 'error', step: null, error: message, installerPath: null })
      showToast(message, 'error')
    }
  }, [selectCreatedRouteOutput, showToast])

  const openVirtualChannelInstaller = useCallback(() => {
    const installerPath = virtualChannel.installerPath
    const openPath = window.mictuner?.openVirtualChannelInstaller
    if (!installerPath || !openPath) return
    void openPath(installerPath)
      .then((failure) => {
        if (failure) showToast(`Не удалось открыть установщик: ${failure}`, 'error')
      })
      .catch(() => showToast('Не удалось открыть установщик виртуального кабеля', 'error'))
  }, [virtualChannel.installerPath, showToast])

  const setMonitoringState = useCallback((enabled: boolean) => {
    setMonitoring(enabled)
    engine.setMonitoring(enabled)
  }, [engine])

  const setProcessingBypassState = useCallback((enabled: boolean) => {
    setProcessingBypassed(enabled)
    engine.setBypass(enabled)
  }, [engine])

  const toggleRecording = useCallback(async () => {
    if (!connected) {
      showToast('Сначала подключите микрофон', 'info')
      return
    }
    if (recording) {
      try {
        const blob = await engine.stopRecording()
        setRecordingUrl(URL.createObjectURL(blob))
        setRecording(false)
        setRecordingSeconds(0)
        showToast('Тестовая запись готова', 'success')
      } catch (error) {
        setRecording(false)
        showToast(audioErrorMessage(error), 'error')
      }
      return
    }
    try {
      if (recordingUrl) {
        URL.revokeObjectURL(recordingUrl)
        setRecordingUrl(null)
      }
      engine.startRecording()
      recordingStartedAt.current = Date.now()
      setRecordingSeconds(0)
      setRecording(true)
      showToast('Запись теста началась', 'info')
    } catch (error) {
      showToast(audioErrorMessage(error), 'error')
    }
  }, [connected, engine, recording, recordingUrl, showToast])

  const clearRecording = useCallback(() => setRecordingUrl(null), [])

  const content = view === 'studio' ? (
    <StudioPage
      settings={settings}
      onSettingsChange={updateSettings}
      onSettingChange={updateOneSetting}
      profiles={allProfiles}
      selectedProfileId={selectedProfileId}
      onApplyProfile={applyProfile}
      onSaveProfile={saveProfile}
      canUndo={history.past.length > 0}
      canRedo={history.future.length > 0}
      onUndo={undo}
      onRedo={redo}
      devices={devices}
      outputDevices={outputDevices}
      selectedDeviceId={selectedDeviceId}
      selectedOutputDeviceId={selectedOutputDeviceId}
      onSelectDevice={selectDevice}
      onSelectOutputDevice={(id) => void selectOutputDevice(id)}
      onAutoLevel={autoLevelInput}
      connected={connected}
      connecting={connecting}
      activeDeviceName={activeDeviceName}
      onConnectionToggle={() => void toggleConnection()}
      monitoring={monitoring}
      onMonitoringChange={setMonitoringState}
      processingBypassed={processingBypassed}
      onProcessingBypassChange={setProcessingBypassState}
      recording={recording}
      recordingSeconds={recordingSeconds}
      recordingUrl={recordingUrl}
      onRecordingToggle={() => void toggleRecording()}
      onRecordingClear={clearRecording}
      snapshot={snapshot}
    />
  ) : view === 'voices' ? (
    <VoicePage
      settings={voiceSettings}
      onSettingsChange={updateVoiceSettings}
      onSettingChange={updateVoiceSetting}
      savedPresets={voicePresets}
      onSavePreset={saveVoicePreset}
      onApplyPreset={applyVoicePreset}
      onDeletePreset={deleteVoicePreset}
      connected={connected}
      monitoring={monitoring}
      onMonitoringChange={setMonitoringState}
      snapshot={snapshot}
      processingBypassed={processingBypassed}
      onOpenStudio={() => setView('studio')}
    />
  ) : view === 'profiles' ? (
    <ProfilesPage profiles={allProfiles} selectedId={selectedProfileId} onApply={applyProfile} onDelete={deleteProfile} />
  ) : (
    <SettingsPage
      devices={devices}
      outputDevices={outputDevices}
      selectedDeviceId={selectedDeviceId}
      selectedOutputDeviceId={selectedOutputDeviceId}
      captureSettings={captureSettings}
      onCaptureSettingChange={updateCaptureSetting}
      connected={connected}
      connecting={connecting}
      monitoring={monitoring}
      activeDeviceName={activeDeviceName}
      linuxDiscordRoute={linuxDiscordRoute}
      theme={theme}
      onThemeChange={setTheme}
      onSelectDevice={(id) => void selectDevice(id)}
      onSelectOutputDevice={(id) => void selectOutputDevice(id)}
      onRefresh={() => void refreshDevices()}
      onConnectMicrophone={() => void toggleConnection()}
      onMonitoringChange={setMonitoringState}
      onPrepareLinuxRoute={() => void prepareLinuxDiscordRoute()}
      virtualChannel={virtualChannel}
      onCreateVirtualChannel={() => void createVirtualChannel()}
      onOpenVirtualChannelInstaller={openVirtualChannelInstaller}
      appStatus={appStatus}
      statusRefreshing={statusRefreshing}
      onRefreshStatus={() => void refreshSystemStatus()}
      onOpenReleases={openReleases}
      onInstallUpdate={installDownloadedUpdate}
      onOpenWindowsSoundSettings={openWindowsSoundSettings}
      onOpenBlackHoleWebsite={openBlackHoleWebsite}
    />
  )

  return (
    <div className="app-frame">
      <TitleBar />
      <div className="app-body">
        <Sidebar view={view} onNavigate={setView} connected={connected} activeDeviceName={activeDeviceName} />
        <main className="workspace">{content}</main>
      </div>
      {toast && (
        <div className={`toast toast-${toast.kind}`} role="status" key={toast.id}>
          <span className="toast-icon">{toast.kind === 'error' ? <CircleAlert size={16} /> : <Check size={16} />}</span>
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Закрыть уведомление"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}
