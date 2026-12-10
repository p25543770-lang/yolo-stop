import { AudioLines, Minus, Square, X } from 'lucide-react'

export default function TitleBar() {
  const action = (value: 'minimize' | 'maximize' | 'close') => window.mictuner?.windowAction(value)

  return (
    <header className="titlebar" aria-label="Панель окна">
      <div className="titlebar-brand" aria-hidden="true">
        <span className="brand-mark"><AudioLines size={17} strokeWidth={1.8} /></span>
        <span className="brand-word">MicTune</span>
      </div>
      <div className="titlebar-center">Студия микрофона <span>·</span> {window.mictuner?.version ?? '1.6.0'}</div>
      <div className="window-controls">
        <button className="window-control" onClick={() => action('minimize')} aria-label="Свернуть MicTune в системный трей" title="Свернуть в трей"><Minus size={14} /></button>
        <button className="window-control" onClick={() => action('maximize')} aria-label="Развернуть окно"><Square size={12} /></button>
        <button className="window-control window-control-close" onClick={() => action('close')} aria-label="Закрыть окно"><X size={15} /></button>
      </div>
    </header>
  )
}
