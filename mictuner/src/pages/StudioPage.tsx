import { useMemo, useState, type FormEvent } from 'react'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  Headphones,
  Mic2,
  MicOff,
  RotateCcw,
  Redo2,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  Undo2,
  Volume2,
  Waves,
} from 'lucide-react'
import type { AudioInputDevice, AudioMeterSnapshot, AudioOutputDevice, ProcessingSettings } from '../audio/types'
import { DEFAULT_SETTINGS } from '../audio/types'
import { findWindowsVirtualCable, isVirtualCablePlaybackDevice } from '../audio/device-routing.mjs'
import { formatDb, LevelMeter, RangeControl, Toggle, WaveformCanvas } from '../components/Controls'
import Dropdown, { type DropdownOption } from '../components/Dropdown'
import type { Profile } from '../profiles'

interface StudioPageProps {
  settings: ProcessingSettings
  onSettingsChange: (next: ProcessingSettings) => void
  onSettingChange: <K extends keyof ProcessingSettings>(key: K, value: ProcessingSettings[K]) => void
  profiles: Profile[]
  selectedProfileId: string
  onApplyProfile: (profile: Profile) => void
  onSaveProfile: (name: string) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
  devices: AudioInputDevice[]
  outputDevices: AudioOutputDevice[]
  selectedDeviceId: string
  selectedOutputDeviceId: string
  onSelectDevice: (id: string) => void
  onSelectOutputDevice: (id: string) => void
  onAutoLevel: () => void
  connected: boolean
  connecting: boolean
  activeDeviceName: string
  onConnectionToggle: () => void
  monitoring: boolean
  onMonitoringChange: (enabled: boolean) => void
  processingBypassed: boolean
  onProcessingBypassChange: (enabled: boolean) => void
  recording: boolean
  recordingSeconds: number
  recordingUrl: string | null
  onRecordingToggle: () => void
  onRecordingClear: () => void
  snapshot: AudioMeterSnapshot
}

const fixed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)} dB`
const shortTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`

export default function StudioPage({
  settings,
  onSettingsChange,
  onSettingChange,
  profiles,
  selectedProfileId,
  onApplyProfile,
  onSaveProfile,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  devices,
  outputDevices,
  selectedDeviceId,
  selectedOutputDeviceId,
  onSelectDevice,
  onSelectOutputDevice,
  onAutoLevel,
  connected,
  connecting,
  activeDeviceName,
  onConnectionToggle,
  monitoring,
  onMonitoringChange,
  processingBypassed,
  onProcessingBypassChange,
  recording,
  recordingSeconds,
  recordingUrl,
  onRecordingToggle,
  onRecordingClear,
  snapshot,
}: StudioPageProps) {
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [showMonitoringHint, setShowMonitoringHint] = useState(false)
  const levelText = connected ? formatDb(snapshot.inputDb) : '−∞ dB'
  const outputLevelText = connected ? formatDb(snapshot.outputDb).replace(' dB', ' dBFS') : '−∞ dBFS'
  const cableOutput = findWindowsVirtualCable(devices, outputDevices).micTuneOutput
  const selectedOutputLabel = outputDevices.find((device) => device.deviceId === selectedOutputDeviceId)?.label ?? ''
  const isCableOutputSelected = isVirtualCablePlaybackDevice(selectedOutputLabel)
  const isWindows = window.mictuner?.platform === 'win32'
  const outputOptions: DropdownOption[] = [
    { value: '', label: 'Системный выход', description: 'Обычные наушники или динамики' },
    ...outputDevices.map((device) => ({
      value: device.deviceId,
      label: device.label,
      description: isVirtualCablePlaybackDevice(device.label)
        ? 'VB-CABLE: обработанный голос можно выбрать в Discord'
        : 'Куда MicTune отправляет обработанный голос',
    })),
  ]
  const eqValues = useMemo(() => [settings.eqLow, settings.eqBody, settings.eqPresence, settings.eqAir], [settings.eqLow, settings.eqBody, settings.eqPresence, settings.eqAir])
  const eqPath = useMemo(() => {
    const values = [0, settings.eqLow, settings.eqBody, settings.eqPresence, settings.eqAir, 0]
    const xs = [0, 72, 154, 248, 326, 400]
    const baseY = 41
    const scale = settings.eqEnabled ? 4.2 : 0
    return values.map((value, index) => `${index === 0 ? 'M' : 'L'} ${xs[index]} ${baseY - value * scale}`).join(' ')
  }, [settings.eqLow, settings.eqBody, settings.eqPresence, settings.eqAir, settings.eqEnabled])
  const chainItems = [
    { name: 'Усиление', value: `+${settings.gainDb} dB`, active: true },
    { name: 'Срез низких', value: settings.lowCutEnabled ? `${settings.lowCutHz} Hz` : 'Выкл', active: settings.lowCutEnabled },
    { name: 'Шумовой гейт', value: settings.gateEnabled ? `${settings.gateThresholdDb} dB` : 'Выкл', active: settings.gateEnabled },
    { name: 'Эквалайзер', value: settings.eqEnabled ? '4 полосы' : 'Выкл', active: settings.eqEnabled },
    { name: 'Компрессор', value: settings.compressorEnabled ? `${settings.compressorRatio}:1 · ${settings.compressorThresholdDb} dB` : 'Выкл', active: settings.compressorEnabled },
  ]

  const saveProfile = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = profileName.trim()
    if (!name) return
    onSaveProfile(name)
    setProfileName('')
    setSaveDialogOpen(false)
  }

  const reset = () => onSettingsChange({ ...DEFAULT_SETTINGS })

  return (
    <div className="page-shell studio-page">
      <div className="page-heading studio-heading">
        <div>
          <div className="breadcrumb">Рабочее место <span>/</span> Студия</div>
          <h1>Настройка микрофона</h1>
          <p className="page-description">Соберите чистый голосовой сигнал и проверьте его в наушниках</p>
        </div>
        <div className="studio-heading-actions">
          <div className={`connection-pill ${connected ? 'is-connected' : ''}`}>
            <span className="status-dot" />
            <span>{connecting ? 'Подключение' : connected ? 'Микрофон подключён' : 'Ожидание входа'}</span>
          </div>
          <button className={`button ${connected ? 'button-secondary' : 'button-primary'} connect-button`} onClick={onConnectionToggle} disabled={connecting}>
            {connected ? <MicOff size={16} /> : <Mic2 size={16} />}
            {connecting ? 'Подключение…' : connected ? 'Отключить' : 'Подключить микрофон'}
          </button>
        </div>
      </div>

      <div className="studio-top-grid">
        <section className="panel signal-panel">
          <div className="card-heading signal-heading">
            <div className="card-heading-title">
              <span className="card-icon"><Activity size={17} /></span>
              <div><h2>Входной сигнал</h2><p>{connected ? activeDeviceName || 'Вход активен' : 'Подключите микрофон, чтобы начать'}</p></div>
            </div>
            <Dropdown
              className="device-select"
              value={selectedDeviceId}
              ariaLabel="Выбрать микрофон"
              leadingIcon={<Mic2 size={15} />}
              onChange={onSelectDevice}
              options={[
                { value: '', label: 'Системный микрофон', description: 'Устройство ввода по умолчанию' },
                ...devices.filter((device) => device.deviceId).map((device): DropdownOption => ({
                  value: device.deviceId,
                  label: device.label,
                  description: 'Доступное устройство ввода',
                })),
              ]}
            />
          </div>
          <div className="signal-chart-wrap">
            <div className="signal-db-scale" aria-hidden="true"><span>0</span><span>−12</span><span>−24</span><span>−48</span></div>
            <div className={`signal-chart ${connected ? 'is-live' : ''}`}>
              <WaveformCanvas snapshot={snapshot} connected={connected} />
              {!connected && <div className="signal-empty"><span className="signal-empty-mark"><Waves size={18} /></span><span>Нет сигнала</span></div>}
            </div>
          </div>
          <div className="signal-chart-footer">
            <span>{connected ? 'Входной уровень' : 'Ждём входящий сигнал'}</span>
            <span className="signal-timebase"><span>−2 с</span><span>−1 с</span><span>сейчас</span></span>
          </div>
        </section>

        <section className="panel input-panel">
          <div className="card-heading">
            <div className="card-heading-title">
              <span className="card-icon"><Waves size={17} /></span>
              <div><h2>Уровень входа</h2><p>После усиления · до эффектов</p></div>
            </div>
            <div className="level-heading-actions">
              <button className="auto-level-button" onClick={onAutoLevel} disabled={!connected || !Number.isFinite(snapshot.peakDb)} title="Скажите фразу: MicTune подберёт усиление для пиков около −12 dBFS"><Sparkles size={13} /> Автоуровень</button>
              <button className="help-button" onClick={() => setShowMonitoringHint(!showMonitoringHint)} aria-label="Информация об уровне" title="Информация об уровне"><CircleHelp size={16} /></button>
            </div>
          </div>
          {showMonitoringHint && <div className="inline-hint">Подстройте усиление так, чтобы пики речи держались примерно между −12 и −6 dBFS</div>}
          <div className="input-level-display">
            <div className="level-number-wrap"><strong>{levelText.replace(' dB', '')}</strong><span>dBFS</span></div>
            <LevelMeter db={snapshot.peakDb} active={connected} />
          </div>
          <div className="output-level-readout"><span>{processingBypassed ? 'Без эффектов' : 'После эффектов'}</span><strong>{outputLevelText}</strong></div>
          <div className={`studio-output-routing ${isCableOutputSelected ? 'is-cable-selected' : ''}`}>
            <div className="studio-output-routing-heading">
              <span className="studio-output-routing-icon"><Volume2 size={14} /></span>
              <div><strong>Выходной маршрут</strong><small>{selectedOutputLabel || 'Системный выход'}</small></div>
            </div>
            <Dropdown
              className="studio-output-select"
              value={selectedOutputDeviceId}
              ariaLabel="Выбрать выход обработанного сигнала"
              onChange={onSelectOutputDevice}
              options={outputOptions}
            />
            {isWindows && cableOutput && (
              <div className="studio-cable-tip">
                <span>{isCableOutputSelected ? 'Discord: выберите CABLE Output' : 'Нет Stereo Mix? Используйте VB-CABLE.'}</span>
                {!isCableOutputSelected && <button type="button" onClick={() => onSelectOutputDevice(cableOutput.deviceId)}>Выбрать кабель<ArrowRight size={12} /></button>}
              </div>
            )}
          </div>
          <RangeControl
            label="Усиление входа"
            value={settings.gainDb}
            min={0}
            max={24}
            step={1}
            format={(value) => `+${value} dB`}
            onChange={(value) => onSettingChange('gainDb', value)}
          />
          <div className="monitor-control">
            <div className="monitor-copy">
              <span className="monitor-icon"><Headphones size={15} /></span>
              <div><strong>Прослушивание</strong><span>{monitoring ? processingBypassed ? 'Сигнал без эффектов' : 'Обработанный сигнал' : 'Только измерение'}</span></div>
            </div>
            <Toggle checked={monitoring} onChange={onMonitoringChange} label="Включить мониторинг" disabled={!connected} />
          </div>
          {monitoring && <div className="monitor-warning"><span />Наушники помогут избежать обратной связи</div>}
        </section>
      </div>

      <div className="processing-section-head">
        <div><h2>Цепочка обработки</h2><p>{processingBypassed ? 'A/B-режим: эффекты временно обходятся' : 'Изменения применяются сразу к мониторингу и тестовой записи'}</p></div>
        <div className="processing-actions">
          <button
            className={`ab-toggle-button ${processingBypassed ? 'is-bypassed' : ''}`}
            onClick={() => onProcessingBypassChange(!processingBypassed)}
            aria-pressed={processingBypassed}
            title={processingBypassed
              ? 'Вернуться к обработанному сигналу'
              : 'Сравнить с исходным сигналом без эффектов'}
          >
            <span className="ab-toggle-mark" aria-hidden="true">A/B</span>
            <span>{processingBypassed ? 'Без эффектов' : 'С эффектами'}</span>
          </button>
          <Dropdown
            className="preset-select"
            value={selectedProfileId}
            ariaLabel="Выбрать профиль обработки"
            prefixLabel="Профиль"
            onChange={(profileId) => {
              const profile = profiles.find((item) => item.id === profileId)
              if (profile) onApplyProfile(profile)
            }}
            options={[
              { value: 'custom', label: 'Свои настройки', description: 'Текущие параметры обработки' },
              ...profiles.map((profile): DropdownOption => ({
                value: profile.id,
                label: profile.name,
                description: profile.description,
              })),
            ]}
          />
          <button className="button button-secondary save-profile-button" onClick={() => setSaveDialogOpen(true)}><Save size={15} /> Сохранить профиль</button>
          <button className="icon-button history-button" onClick={onUndo} disabled={!canUndo} title="Отменить последнее изменение · Ctrl/Cmd+Z" aria-label="Отменить последнее изменение"><Undo2 size={15} /></button>
          <button className="icon-button history-button" onClick={onRedo} disabled={!canRedo} title="Повторить изменение · Ctrl/Cmd+Shift+Z" aria-label="Повторить изменение"><Redo2 size={15} /></button>
          <button className="icon-button reset-button" onClick={reset} title="Сбросить настройки" aria-label="Сбросить настройки"><RotateCcw size={15} /></button>
        </div>
      </div>

      <div className="processing-grid">
        <section className={`panel eq-panel ${settings.eqEnabled ? '' : 'module-disabled'}`}>
          <div className="module-heading">
            <div className="module-title-wrap"><span className="module-icon"><Waves size={17} /></span><div><h3>Эквалайзер</h3><p>Тональный баланс голоса</p></div></div>
            <Toggle checked={settings.eqEnabled} onChange={(value) => onSettingChange('eqEnabled', value)} label="Включить эквалайзер" />
          </div>
          <div className="eq-curve-wrap" aria-label="График настроек эквалайзера">
            <div className="eq-grid"><span /><span /><span /><span /><span /></div>
            <svg viewBox="0 0 400 82" preserveAspectRatio="none" aria-hidden="true">
              <path d={eqPath} className="eq-curve" />
              <path d={`${eqPath} L 400 82 L 0 82 Z`} className="eq-curve-fill" />
            </svg>
          </div>
          <div className="eq-frequency-labels"><span>80 Hz</span><span>350 Hz</span><span>3.2 kHz</span><span>8.5 kHz</span></div>
          <div className="eq-band-grid">
            <RangeControl label="Низ" value={eqValues[0]} min={-6} max={6} step={0.5} format={fixed} onChange={(value) => onSettingChange('eqLow', value)} disabled={!settings.eqEnabled} />
            <RangeControl label="Тело" value={eqValues[1]} min={-6} max={6} step={0.5} format={fixed} onChange={(value) => onSettingChange('eqBody', value)} disabled={!settings.eqEnabled} />
            <RangeControl label="Присутствие" value={eqValues[2]} min={-6} max={6} step={0.5} format={fixed} onChange={(value) => onSettingChange('eqPresence', value)} disabled={!settings.eqEnabled} />
            <RangeControl label="Воздух" value={eqValues[3]} min={-6} max={6} step={0.5} format={fixed} onChange={(value) => onSettingChange('eqAir', value)} disabled={!settings.eqEnabled} />
          </div>
        </section>

        <div className="dynamics-stack">
          <section className={`panel compact-module ${settings.lowCutEnabled ? '' : 'module-disabled'}`}>
            <div className="module-heading">
              <div className="module-title-wrap"><span className="module-icon"><Waves size={17} /></span><div><h3>Срез низких частот</h3><p>Убирает гул и вибрацию</p></div></div>
              <Toggle checked={settings.lowCutEnabled} onChange={(value) => onSettingChange('lowCutEnabled', value)} label="Включить фильтр низких частот" />
            </div>
            <div className="frequency-options" role="group" aria-label="Частота среза">
              {[60, 80, 100, 120].map((value) => <button key={value} className={settings.lowCutHz === value ? 'is-selected' : ''} onClick={() => onSettingChange('lowCutHz', value)} disabled={!settings.lowCutEnabled}>{value}<span>Hz</span></button>)}
            </div>
          </section>

          <section className={`panel compact-module gate-module ${settings.gateEnabled ? '' : 'module-disabled'}`}>
            <div className="module-heading">
              <div className="module-title-wrap"><span className="module-icon"><Activity size={17} /></span><div><h3>Шумовой гейт</h3><p>Закрывает вход в паузах</p></div></div>
              <Toggle checked={settings.gateEnabled} onChange={(value) => onSettingChange('gateEnabled', value)} label="Включить шумовой гейт" />
            </div>
            <RangeControl
              label="Порог открытия"
              value={settings.gateThresholdDb}
              min={-60}
              max={-24}
              step={1}
              format={(value) => `${value} dB`}
              onChange={(value) => onSettingChange('gateThresholdDb', value)}
              disabled={!settings.gateEnabled}
            />
          </section>

          <section className={`panel compact-module compressor-module ${settings.compressorEnabled ? '' : 'module-disabled'}`}>
            <div className="module-heading">
              <div className="module-title-wrap"><span className="module-icon"><AudioLinesIcon /></span><div><h3>Компрессор</h3><p>Сдерживает резкие пики речи</p></div></div>
              <Toggle checked={settings.compressorEnabled} onChange={(value) => onSettingChange('compressorEnabled', value)} label="Включить компрессор" />
            </div>
            <RangeControl
              label="Порог"
              value={settings.compressorThresholdDb}
              min={-36}
              max={-6}
              step={1}
              format={(value) => `${value} dB`}
              onChange={(value) => onSettingChange('compressorThresholdDb', value)}
              disabled={!settings.compressorEnabled}
            />
            <div className="ratio-row">
              <span>Соотношение</span>
              <div className="ratio-options" role="group" aria-label="Соотношение компрессии">
                {[2, 2.5, 3, 4].map((value) => <button key={value} className={settings.compressorRatio === value ? 'is-selected' : ''} onClick={() => onSettingChange('compressorRatio', value)} disabled={!settings.compressorEnabled}>{value}:1</button>)}
              </div>
            </div>
          </section>
        </div>
      </div>

      <details className="advanced-settings panel">
        <summary className="advanced-settings-summary">
          <span className="advanced-settings-icon"><SlidersHorizontal size={16} /></span>
          <span className="advanced-summary-copy"><strong>Расширенные настройки микрофона</strong><span>Точная настройка реакции гейта и компрессора</span></span>
          <ChevronDown className="advanced-settings-chevron" size={16} />
        </summary>
        <div className="advanced-settings-grid">
          <section className="advanced-setting-group">
            <div className="advanced-setting-heading"><h3>Шумовой гейт</h3><p>Скорость открытия и закрытия при речи и паузах</p></div>
            <div className="advanced-range-grid">
              <RangeControl label="Атака" value={settings.gateAttackMs} min={1} max={80} step={1} format={(value) => `${value} ms`} onChange={(value) => onSettingChange('gateAttackMs', value)} disabled={!settings.gateEnabled} />
              <RangeControl label="Удержание" value={settings.gateHoldMs} min={40} max={600} step={20} format={(value) => `${value} ms`} onChange={(value) => onSettingChange('gateHoldMs', value)} disabled={!settings.gateEnabled} />
              <RangeControl label="Спад" value={settings.gateReleaseMs} min={20} max={600} step={10} format={(value) => `${value} ms`} onChange={(value) => onSettingChange('gateReleaseMs', value)} disabled={!settings.gateEnabled} />
            </div>
          </section>
          <section className="advanced-setting-group">
            <div className="advanced-setting-heading"><h3>Компрессор</h3><p>Сглаживание пиков и мягкость перехода порога</p></div>
            <div className="advanced-range-grid">
              <RangeControl label="Атака" value={settings.compressorAttackMs} min={1} max={80} step={1} format={(value) => `${value} ms`} onChange={(value) => onSettingChange('compressorAttackMs', value)} disabled={!settings.compressorEnabled} />
              <RangeControl label="Спад" value={settings.compressorReleaseMs} min={30} max={600} step={10} format={(value) => `${value} ms`} onChange={(value) => onSettingChange('compressorReleaseMs', value)} disabled={!settings.compressorEnabled} />
              <RangeControl label="Колено" value={settings.compressorKneeDb} min={0} max={24} step={1} format={(value) => `${value} dB`} onChange={(value) => onSettingChange('compressorKneeDb', value)} disabled={!settings.compressorEnabled} />
            </div>
          </section>
        </div>
      </details>

      <div className="test-record-bar panel">
        <div className="test-record-copy">
          <span className={`record-icon ${recording ? 'is-recording' : ''}`}>{recording ? <span /> : <Square size={13} fill="currentColor" />}</span>
          <div><strong>{recording ? 'Запись теста' : 'Проверка звучания'}</strong><span>{recording ? `Идёт запись · ${shortTime(recordingSeconds)}` : 'Запишите фразу и сравните обработанный результат'}</span></div>
        </div>
        <button className={`button ${recording ? 'button-record-stop' : 'button-secondary'} record-button`} onClick={onRecordingToggle} disabled={!connected && !recording}>
          {recording ? <Square size={14} fill="currentColor" /> : <span className="record-dot" />}
          {recording ? 'Остановить запись' : 'Начать тест'}
        </button>
      </div>

      {recordingUrl && !recording && (
        <section className="recording-result panel">
          <div className="recording-result-copy"><span className="recording-check"><Check size={15} /></span><div><strong>Тестовая запись готова</strong><span>Воспроизведите её, чтобы оценить обработку</span></div></div>
          <audio src={recordingUrl} controls />
          <a className="download-recording" href={recordingUrl} download="mictune-test.webm" aria-label="Скачать тестовую запись"><span>Скачать</span></a>
          <button className="text-button" onClick={onRecordingClear}>Скрыть</button>
        </section>
      )}

      <div className="signal-scope-note"><span className="note-line" />Сигнал обрабатывается на компьютере. Для подключения к Discord откройте Настройки → карточку Discord.</div>

      {saveDialogOpen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSaveDialogOpen(false) }}>
          <form className="save-profile-modal panel" onSubmit={saveProfile}>
            <div className="modal-icon"><Save size={18} /></div>
            <h2>Сохранить профиль</h2>
            <p>Текущие параметры обработки будут доступны в разделе «Профили»</p>
            <label className="field-label" htmlFor="profile-name">Название</label>
            <input id="profile-name" autoFocus maxLength={32} value={profileName} onChange={(event) => setProfileName(event.currentTarget.value)} placeholder="Например, голос для звонков" />
            <div className="modal-actions">
              <button type="button" className="button button-secondary" onClick={() => setSaveDialogOpen(false)}>Отмена</button>
              <button type="submit" className="button button-primary" disabled={!profileName.trim()}>Сохранить</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function AudioLinesIcon() {
  return <span className="compressor-icon-bars" aria-hidden="true"><i /><i /><i /><i /></span>
}
