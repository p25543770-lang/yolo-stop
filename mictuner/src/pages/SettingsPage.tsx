import { AlertCircle, Check, ExternalLink, Headphones, Info, Palette, RefreshCw, SlidersHorizontal } from 'lucide-react'
import type { AudioInputDevice, AudioOutputDevice, CaptureSettings } from '../audio/types'
import type { AppStatusSnapshot, RepositoryStatus, UpdateStatus } from '../update/types'
import type { VirtualChannelState } from '../components/DiscordSetupGuide'
import { Toggle } from '../components/Controls'
import DiscordSetupGuide, { type LinuxDiscordRouteState } from '../components/DiscordSetupGuide'
import { APP_THEMES, type AppTheme } from '../theme'

interface SettingsPageProps {
  devices: AudioInputDevice[]
  outputDevices: AudioOutputDevice[]
  selectedDeviceId: string
  selectedOutputDeviceId: string
  captureSettings: CaptureSettings
  onCaptureSettingChange: <K extends keyof CaptureSettings>(key: K, value: CaptureSettings[K]) => void
  connected: boolean
  connecting: boolean
  monitoring: boolean
  activeDeviceName: string
  linuxDiscordRoute: LinuxDiscordRouteState
  virtualChannel: VirtualChannelState
  theme: AppTheme
  onThemeChange: (theme: AppTheme) => void
  onSelectDevice: (deviceId: string) => void
  onSelectOutputDevice: (deviceId: string) => void
  onRefresh: () => void
  onConnectMicrophone: () => void
  onMonitoringChange: (enabled: boolean) => void
  onPrepareLinuxRoute: () => void
  onCreateVirtualChannel: () => void
  onOpenVirtualChannelInstaller: () => void
  appStatus: AppStatusSnapshot
  statusRefreshing: boolean
  onRefreshStatus: () => void
  onOpenReleases: () => void
  onInstallUpdate: () => void
  onOpenWindowsSoundSettings: () => void
  onOpenBlackHoleWebsite: () => void
}

const platformName = () => {
  const platform = window.mictuner?.platform
  if (platform === 'darwin') return 'macOS'
  if (platform === 'win32') return 'Windows'
  if (platform === 'linux') return 'Linux'
  return 'Предварительный просмотр'
}

function formatStatusDate(value: string | null) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function parseStableVersion(value: string) {
  const match = value.trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)(?:\+[0-9A-Za-z.-]+)?$/)
  return match ? match.slice(1).map(Number) : null
}

function isNewerVersion(candidate: string, current: string) {
  const candidateParts = parseStableVersion(candidate)
  const currentParts = parseStableVersion(current)
  if (!candidateParts || !currentParts) return false

  for (let index = 0; index < 3; index += 1) {
    const difference = (candidateParts[index] ?? 0) - (currentParts[index] ?? 0)
    if (difference !== 0) return difference > 0
  }
  return false
}

function updateTitle(status: UpdateStatus) {
  switch (status.phase) {
    case 'idle': return 'Ожидает проверки'
    case 'checking': return 'Проверяем обновления…'
    case 'up-to-date': return 'Установлена последняя версия'
    case 'available': return `Доступна версия ${status.latestVersion ?? ''}`.trim()
    case 'downloading': return `Загрузка обновления${status.progress === null ? '…' : ` · ${status.progress}%`}`
    case 'downloaded': return 'Обновление готово к установке'
    case 'no-release': return 'Пока нет релизов для обновления'
    case 'not-installed': return 'Только в установленной версии'
    case 'error': return 'Не удалось проверить обновления'
  }
}

function updateDetails(status: UpdateStatus) {
  switch (status.phase) {
    case 'idle': return 'MicTune проверит обновления автоматически.'
    case 'checking': return 'Проверяем наличие новой версии в GitHub Releases.'
    case 'up-to-date': return status.latestVersion ? `Текущая версия: ${status.currentVersion} · Последняя: ${status.latestVersion}` : `Текущая версия: ${status.currentVersion}`
    case 'available': return 'Новая версия загружается в фоне.'
    case 'downloading': return 'Загрузка идёт в фоне; обновление установится после закрытия MicTune.'
    case 'downloaded': return `Закройте MicTune, чтобы установить ${status.latestVersion ?? 'обновление'}.`
    case 'no-release': return 'В репозитории пока нет опубликованной версии для автообновления.'
    case 'not-installed': return 'Статус автообновления доступен в установленной настольной версии.'
    case 'error': return status.error ?? 'Проверьте подключение к интернету и попробуйте ещё раз.'
  }
}

function repositoryTitle(status: RepositoryStatus) {
  switch (status.phase) {
    case 'checking': return 'Проверяем GitHub…'
    case 'available': return status.latestRelease ? `Последний релиз: ${status.latestRelease.tagName}` : 'Релизы найдены'
    case 'none': return 'Опубликованных релизов пока нет'
    case 'error': return 'Статус GitHub недоступен'
  }
}

function repositoryDetails(status: RepositoryStatus) {
  if (status.phase === 'available' && status.latestRelease) {
    const publishedAt = formatStatusDate(status.latestRelease.publishedAt)
    const releaseKind = status.latestRelease.prerelease ? 'Предварительный релиз' : 'Стабильный релиз'
    return [releaseKind, publishedAt].filter(Boolean).join(' · ')
  }
  if (status.phase === 'none') return 'Проверка завершена: в репозитории ещё не опубликовано ни одного релиза.'
  if (status.phase === 'error') {
    const lastKnown = status.latestRelease ? ` Последний известный релиз: ${status.latestRelease.tagName}.` : ''
    return `${status.error ?? 'Проверьте подключение к интернету и повторите проверку.'}${lastKnown}`
  }
  return 'Получаем информацию о последних опубликованных версиях.'
}

export default function SettingsPage({ devices, outputDevices, selectedDeviceId, selectedOutputDeviceId, captureSettings, onCaptureSettingChange, connected, connecting, monitoring, activeDeviceName, linuxDiscordRoute, virtualChannel, theme, onThemeChange, onSelectDevice, onSelectOutputDevice, onRefresh, onConnectMicrophone, onMonitoringChange, onPrepareLinuxRoute, onCreateVirtualChannel, onOpenVirtualChannelInstaller, appStatus, statusRefreshing, onRefreshStatus, onOpenReleases, onInstallUpdate, onOpenWindowsSoundSettings, onOpenBlackHoleWebsite }: SettingsPageProps) {
  const latestRelease = appStatus.repository.latestRelease
  const hasNewerStableRelease = Boolean(
    latestRelease
    && !latestRelease.prerelease
    && isNewerVersion(latestRelease.tagName, appStatus.update.currentVersion)
    && appStatus.repository.phase !== 'checking',
  )
  const updateDownloaded = appStatus.update.phase === 'downloaded'
  const captureProcessingActive = captureSettings.noiseSuppression || captureSettings.echoCancellation || captureSettings.autoGainControl
  const updateIsWorking = statusRefreshing || ['checking', 'available', 'downloading'].includes(appStatus.update.phase) || appStatus.repository.phase === 'checking'
  const hasDownloadError = appStatus.update.phase === 'error'
  const updateTone = hasDownloadError ? 'is-error' : ['up-to-date', 'downloaded'].includes(appStatus.update.phase) ? 'is-good' : 'is-neutral'
  const updateMark = hasDownloadError
    ? <AlertCircle size={16} />
    : ['checking', 'available', 'downloading'].includes(appStatus.update.phase)
      ? <RefreshCw size={16} />
      : ['up-to-date', 'downloaded'].includes(appStatus.update.phase)
        ? <Check size={16} />
        : <Info size={16} />
  const repositoryTone = appStatus.repository.phase === 'error' ? 'is-error' : appStatus.repository.phase === 'available' ? 'is-good' : 'is-neutral'
  const updateCheckedAt = formatStatusDate(appStatus.update.checkedAt)
  const repositoryCheckedAt = formatStatusDate(appStatus.repository.checkedAt)

  return (
    <div className="page-shell subpage">
      <div className="page-heading">
        <div>
          <div className="breadcrumb">MicTune <span>/</span> Настройки</div>
          <h1>Настройки</h1>
          <p className="page-description">Устройства ввода и вывода обработанного сигнала</p>
        </div>
      </div>

      <div className="settings-layout">
        <DiscordSetupGuide
          platform={window.mictuner?.platform}
          inputDevices={devices}
          outputDevices={outputDevices}
          selectedInputDeviceId={selectedDeviceId}
          selectedOutputDeviceId={selectedOutputDeviceId}
          connected={connected}
          connecting={connecting}
          monitoring={monitoring}
          activeDeviceName={activeDeviceName}
          linuxRoute={linuxDiscordRoute}
          onSelectInputDevice={onSelectDevice}
          onSelectOutputDevice={onSelectOutputDevice}
          onConnectMicrophone={onConnectMicrophone}
          onMonitoringChange={onMonitoringChange}
          onRefreshDevices={onRefresh}
          onOpenWindowsSoundSettings={onOpenWindowsSoundSettings}
          onOpenBlackHoleWebsite={onOpenBlackHoleWebsite}
          onPrepareLinuxRoute={onPrepareLinuxRoute}
          virtualChannel={virtualChannel}
          onCreateVirtualChannel={onCreateVirtualChannel}
          onOpenVirtualChannelInstaller={onOpenVirtualChannelInstaller}
        />

        <section className="panel settings-panel capture-settings-panel">
          <div className="settings-section-head">
            <span className="settings-section-icon"><SlidersHorizontal size={17} /></span>
            <div><h2>Обработка входа</h2><p>{connected ? 'Параметры применяются к подключённому микрофону' : 'Параметры сохранятся и применятся при подключении'}</p></div>
          </div>
          <div className="capture-options">
            <div className="capture-option">
              <div className="capture-option-copy"><strong>Подавление шума</strong><span>Системное снижение фонового шума; может менять тембр голоса.</span></div>
              <Toggle checked={captureSettings.noiseSuppression} onChange={(value) => onCaptureSettingChange('noiseSuppression', value)} label="Включить системное подавление шума" />
            </div>
            <div className="capture-option">
              <div className="capture-option-copy"><strong>Эхоподавление</strong><span>Полезно при выводе через динамики; для наушников обычно не требуется.</span></div>
              <Toggle checked={captureSettings.echoCancellation} onChange={(value) => onCaptureSettingChange('echoCancellation', value)} label="Включить эхоподавление" />
            </div>
            <div className="capture-option">
              <div className="capture-option-copy"><strong>Автоусиление системы</strong><span>Автоматически меняет уровень входа; отключите для ручной настройки.</span></div>
              <Toggle checked={captureSettings.autoGainControl} onChange={(value) => onCaptureSettingChange('autoGainControl', value)} label="Включить системное автоусиление" />
            </div>
          </div>
          <p className="capture-settings-footnote">Доступность зависит от микрофона и драйвера. MicTune может получить отказ, если устройство не поддерживает выбранную функцию.</p>
        </section>

        <section className="panel settings-panel">
          <div className="settings-section-head">
            <span className="settings-section-icon"><Headphones size={17} /></span>
            <div><h2>Мониторинг</h2><p>Прослушивание обработанного сигнала</p></div>
          </div>
          <div className={`settings-note ${captureProcessingActive ? 'warning-note' : 'positive-note'}`}>
            <span className="note-icon">{captureProcessingActive ? <AlertCircle size={15} /> : <Check size={15} />}</span>
            <div>
              <strong>{captureProcessingActive ? 'Системная обработка включена' : 'Чистый входной сигнал'}</strong>
              <span>{captureProcessingActive ? 'Шумоподавление, эхоподавление или автоусиление могут влиять на тембр.' : 'Системные коррекции выключены — уровень и фильтры полностью контролируются в студии.'}</span>
            </div>
          </div>
          <div className="settings-note warning-note">
            <span className="note-icon"><AlertCircle size={15} /></span>
            <div><strong>Для мониторинга используйте наушники</strong><span>Так звук из колонок не попадёт обратно в микрофон</span></div>
          </div>
        </section>

        <section className="panel settings-panel theme-settings-panel">
          <div className="settings-section-head">
            <span className="settings-section-icon"><Palette size={17} /></span>
            <div><h2>Оформление</h2><p>Выберите атмосферу рабочей студии</p></div>
          </div>
          <div className="theme-choice-grid">
            {APP_THEMES.map((option) => (
              <button
                type="button"
                key={option.id}
                className={`theme-choice ${theme === option.id ? 'is-selected' : ''}`}
                onClick={() => onThemeChange(option.id)}
                aria-pressed={theme === option.id}
              >
                <span className="theme-preview" data-preview-theme={option.id} aria-hidden="true">
                  <span className="theme-preview-sidebar"><i /></span>
                  <span className="theme-preview-content"><i /><i /><b /></span>
                  <span className="theme-preview-glow" />
                </span>
                <span className="theme-choice-copy"><strong>{option.name}</strong><span>{option.description}</span></span>
                {theme === option.id && <span className="theme-selected-mark"><Check size={13} /></span>}
              </button>
            ))}
          </div>
        </section>

        <section className="panel settings-panel app-status-panel">
          <div className="settings-section-head">
            <span className="settings-section-icon"><RefreshCw size={17} /></span>
            <div><h2>Обновления и релизы</h2><p>Версия приложения и опубликованные сборки MicTune</p></div>
          </div>
          <div className="app-status-grid">
            <article className={`app-status-card ${updateTone}`}>
              <span className="app-status-mark">{updateMark}</span>
              <div className="app-status-copy">
                <span className="app-status-label">Статус обновления · текущая версия {appStatus.update.currentVersion}</span>
                <strong>{updateTitle(appStatus.update)}</strong>
                <p>{updateDetails(appStatus.update)}</p>
                {appStatus.update.phase === 'downloading' && appStatus.update.progress !== null && (
                  <div className="update-progress" role="progressbar" aria-label="Загрузка обновления" aria-valuemin={0} aria-valuemax={100} aria-valuenow={appStatus.update.progress}>
                    <span style={{ width: `${appStatus.update.progress}%` }} />
                  </div>
                )}
                {updateCheckedAt && <small>Проверено: {updateCheckedAt}</small>}
              </div>
            </article>
            <article className={`app-status-card ${repositoryTone}`}>
              <span className="app-status-mark">
                {appStatus.repository.phase === 'error' ? <AlertCircle size={16} /> : appStatus.repository.phase === 'checking' ? <RefreshCw size={16} className="is-spinning" /> : appStatus.repository.phase === 'available' ? <Check size={16} /> : <Info size={16} />}
              </span>
              <div className="app-status-copy">
                <span className="app-status-label">Статус репозитория GitHub</span>
                <strong>{repositoryTitle(appStatus.repository)}</strong>
                <p>{repositoryDetails(appStatus.repository)}</p>
                {repositoryCheckedAt && <small>Проверено: {repositoryCheckedAt}</small>}
              </div>
            </article>
          </div>
          <div className="app-status-actions">
            <button type="button" className="button button-secondary" onClick={onRefreshStatus} disabled={updateIsWorking || !window.mictuner}>
              <RefreshCw size={14} className={updateIsWorking ? 'is-spinning' : ''} />
              {statusRefreshing ? 'Проверяем…' : 'Проверить сейчас'}
            </button>
            {updateDownloaded && (
              <button type="button" className="button button-primary app-update-action" onClick={onInstallUpdate} disabled={!window.mictuner}>
                <RefreshCw size={14} /> Перезапустить и обновить
              </button>
            )}
            <button type="button" className="button button-secondary" onClick={onOpenReleases} disabled={!window.mictuner}>
              <ExternalLink size={14} /> Все релизы на GitHub
            </button>
          </div>
          <p className="app-status-footnote">
            {updateDownloaded
              ? 'Обновление загрузилось в фоне. Перезапустите MicTune сейчас или закройте приложение позже — установка начнётся автоматически.'
              : appStatus.update.phase === 'downloading'
                ? 'Новая версия скачивается автоматически в фоне. Ничего запускать вручную не нужно.'
                : hasNewerStableRelease && ['idle', 'error'].includes(appStatus.update.phase)
                  ? 'Найдена новая версия. MicTune попробует загрузить её автоматически; после загрузки останется только перезапустить приложение.'
                  : 'В установленной версии MicTune проверяет и загружает обновления в фоне; запускать скачанный Setup вручную не нужно.'}
          </p>
        </section>

        <section className="panel settings-panel app-about-panel">
          <div className="settings-section-head">
            <span className="settings-section-icon"><Info size={17} /></span>
            <div><h2>О приложении</h2><p>MicTune — настольная студия для настройки микрофона</p></div>
          </div>
          <div className="about-table">
            <div><span>Версия</span><strong>{window.mictuner?.version ?? '1.6.0'}</strong></div>
            <div><span>Система</span><strong>{platformName()}</strong></div>
            <div><span>Обработка</span><strong>Web Audio · локально</strong></div>
          </div>
          <div className="settings-note info-note">
            <span className="note-icon"><Info size={15} /></span>
            <div><strong>Настройка Discord — выше</strong><span>Windows: кнопка «Создать виртуальный канал» установит VB-CABLE, либо используйте Stereo Mix. Linux: MicTune создаст маршрут через PipeWire. Для macOS — установка BlackHole в один клик.</span></div>
          </div>
        </section>
      </div>
    </div>
  )
}
