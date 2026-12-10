import { AudioLines, AudioWaveform, Mic2, Settings2, WandSparkles } from 'lucide-react'

type AppView = 'studio' | 'voices' | 'profiles' | 'settings'

interface SidebarProps {
  view: AppView
  onNavigate: (view: AppView) => void
  connected: boolean
  activeDeviceName?: string
}

const navigation: { id: AppView; label: string; icon: typeof Mic2 }[] = [
  { id: 'studio', label: 'Студия', icon: AudioWaveform },
  { id: 'voices', label: 'Голоса', icon: WandSparkles },
  { id: 'profiles', label: 'Профили', icon: AudioLines },
  { id: 'settings', label: 'Настройки', icon: Settings2 },
]

export default function Sidebar({ view, onNavigate, connected, activeDeviceName }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="brand-mark"><AudioLines size={18} strokeWidth={1.8} /></span>
        <div>
          <span className="sidebar-brand-name">MicTune</span>
          <span className="sidebar-brand-caption">VOICE WORKSPACE</span>
        </div>
      </div>

      <div className="sidebar-section-label">Рабочее место</div>
      <nav className="side-nav" aria-label="Разделы приложения">
        {navigation.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`nav-item ${view === id ? 'is-active' : ''}`}
            aria-label={label}
            onClick={() => onNavigate(id)}
            aria-current={view === id ? 'page' : undefined}
          >
            <Icon size={18} strokeWidth={1.75} />
            <span>{label}</span>
            {view === id && <span className="nav-active-mark" />}
          </button>
        ))}
      </nav>

      <div className="sidebar-spacer" />

      <section className="device-status" aria-live="polite">
        <div className="device-status-head">
          <span className={`status-dot ${connected ? 'is-on' : ''}`} />
          <span>{connected ? 'Вход активен' : 'Ожидание входа'}</span>
        </div>
        <div className="device-status-name">{connected ? activeDeviceName || 'Микрофон подключён' : 'Микрофон не подключён'}</div>
        {connected && <div className="device-status-detail">Обработка внутри MicTune</div>}
      </section>

      <div className="sidebar-footnote">
        <span className="footnote-line"><span>Движок</span><span>Web Audio</span></span>
        <span className="footnote-line"><span>Версия</span><span>{window.mictuner?.version ?? '1.6.0'}</span></span>
      </div>
    </aside>
  )
}
