import { useEffect, useRef, type CSSProperties } from 'react'
import type { AudioMeterSnapshot } from '../audio/types'

interface RangeControlProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format: (value: number) => string
  onChange: (value: number) => void
  disabled?: boolean
}

export function RangeControl({ label, value, min, max, step = 1, format, onChange, disabled = false }: RangeControlProps) {
  const progress = ((value - min) / (max - min)) * 100
  const style = { '--range-progress': `${progress}%` } as CSSProperties

  return (
    <label className={`range-control ${disabled ? 'is-disabled' : ''}`}>
      <span className="range-control-head">
        <span className="range-label">{label}</span>
        <span className="range-value" aria-live="polite">{format(value)}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={style}
        onChange={(event) => onChange(Number(event.currentTarget.value))}
      />
    </label>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, disabled = false }: ToggleProps) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? 'is-checked' : ''}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-knob" />
    </button>
  )
}

interface WaveformProps {
  snapshot: AudioMeterSnapshot
  connected: boolean
}

export function WaveformCanvas({ snapshot, connected }: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const drawRef = useRef<(() => void) | null>(null)
  const liveRef = useRef({ snapshot, connected })
  liveRef.current = { snapshot, connected }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return

    const draw = () => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.round(rect.width * ratio)
      canvas.height = Math.round(rect.height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      const width = rect.width
      const height = rect.height
      const center = height / 2
      const { snapshot: currentSnapshot, connected: isConnected } = liveRef.current
      const styles = getComputedStyle(canvas)
      const accent = styles.getPropertyValue('--accent').trim() || '#c6df89'
      const accentRgb = styles.getPropertyValue('--accent-rgb').trim() || '198, 223, 137'
      const gridColor = styles.getPropertyValue('--wave-grid').trim() || 'rgba(210, 219, 197, 0.08)'
      const axisColor = styles.getPropertyValue('--wave-axis').trim() || 'rgba(210, 219, 197, 0.16)'
      context.clearRect(0, 0, width, height)

      context.lineWidth = 1
      context.strokeStyle = gridColor
      for (let i = 0; i < 5; i += 1) {
        const y = (height / 4) * i
        context.beginPath()
        context.moveTo(0, y)
        context.lineTo(width, y)
        context.stroke()
      }
      for (let i = 1; i < 8; i += 1) {
        const x = (width / 8) * i
        context.beginPath()
        context.moveTo(x, 0)
        context.lineTo(x, height)
        context.stroke()
      }

      context.beginPath()
      context.moveTo(0, center)
      context.lineTo(width, center)
      context.strokeStyle = axisColor
      context.stroke()

      if (!isConnected) return
      const samples = currentSnapshot.waveform
      if (samples.length < 2) return
      context.beginPath()
      samples.forEach((sample, index) => {
        const x = (index / (samples.length - 1)) * width
        const y = center - Math.max(-1, Math.min(1, sample * 3.3)) * center * 0.82
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      })
      context.lineWidth = 1.6
      context.lineJoin = 'round'
      context.lineCap = 'round'
      context.strokeStyle = accent
      context.shadowColor = `rgba(${accentRgb}, 0.48)`
      context.shadowBlur = 13
      context.stroke()
      context.shadowBlur = 0

      context.lineTo(width, center)
      context.lineTo(0, center)
      context.closePath()
      const fill = context.createLinearGradient(0, 0, 0, height)
      fill.addColorStop(0, `rgba(${accentRgb}, 0.15)`)
      fill.addColorStop(0.5, `rgba(${accentRgb}, 0.01)`)
      fill.addColorStop(1, `rgba(${accentRgb}, 0.08)`)
      context.fillStyle = fill
      context.fill()
    }

    drawRef.current = draw
    draw()
    const resizeObserver = new ResizeObserver(draw)
    resizeObserver.observe(canvas)
    const themeObserver = new MutationObserver(draw)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      resizeObserver.disconnect()
      themeObserver.disconnect()
      drawRef.current = null
    }
  }, [])

  useEffect(() => {
    drawRef.current?.()
  }, [snapshot, connected])

  return <canvas ref={canvasRef} className="waveform-canvas" aria-label={connected ? 'График входящего сигнала' : 'График ожидает входящий сигнал'} />
}

export function LevelMeter({ db, active }: { db: number; active: boolean }) {
  const percent = active && Number.isFinite(db) ? Math.min(100, Math.max(0, ((db + 60) / 60) * 100)) : 0
  const activeSegments = Math.round((percent / 100) * 18)

  return (
    <div className="level-meter" role="meter" aria-label="Уровень входного сигнала" aria-valuemin={-60} aria-valuemax={0} aria-valuenow={active && Number.isFinite(db) ? Math.round(db) : -60}>
      <div className="level-meter-segments">
        {Array.from({ length: 18 }, (_, index) => {
          const filled = index < activeSegments
          const isPeak = index >= 15
          return <span key={index} className={`meter-segment ${filled ? 'is-filled' : ''} ${isPeak ? 'is-peak' : ''}`} />
        })}
      </div>
      <div className="level-meter-scale"><span>0</span><span>−12</span><span>−24</span><span>−48</span></div>
    </div>
  )
}

export const formatDb = (value: number, digits = 1) => Number.isFinite(value) ? `${value > 0 ? '+' : ''}${value.toFixed(digits)} dB` : '−∞ dB'
