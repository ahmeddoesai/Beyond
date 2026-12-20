import { useRef, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { fmt } from './draw'

/** How a slider's travel maps to its value: `sqrt` gives fine control near zero, `log` spans decades. */
export type Curve = 'linear' | 'sqrt' | 'log' | 'signed-sqrt'

const toValue = (u: number, min: number, max: number, curve: Curve) => {
  if (curve === 'log') return min * (max / min) ** u
  if (curve === 'sqrt') return min + (max - min) * u * u
  if (curve === 'signed-sqrt') {
    const c = 2 * u - 1
    return Math.sign(c) * c * c * Math.max(-min, max)
  }
  return min + (max - min) * u
}
const toTravel = (v: number, min: number, max: number, curve: Curve) => {
  const u = curve === 'log' ? Math.log(v / min) / Math.log(max / min)
    : curve === 'sqrt' ? Math.sqrt((v - min) / (max - min))
    : curve === 'signed-sqrt' ? (Math.sign(v) * Math.sqrt(Math.abs(v) / Math.max(-min, max)) + 1) / 2
    : (v - min) / (max - min)
  return Math.min(1, Math.max(0, Number.isFinite(u) ? u : 0))
}

interface Props {
  label: string
  unit: string
  value: number
  min: number
  max: number
  curve: Curve
  round: (v: number) => number
  rtl: boolean
  onChange: (value: number) => void
}

/**
 * A range control that also answers the shell's synthetic hand pointers, which native range
 * inputs ignore. No pointer capture: moves are followed on the window until release.
 */
export function Slider({ label, unit, value, min, max, curve, round, rtl, onChange }: Props) {
  const track = useRef<HTMLDivElement>(null)
  const travel = toTravel(value, min, max, curve)
  const set = (u: number) => onChange(Math.min(max, Math.max(min, round(toValue(Math.min(1, Math.max(0, u)), min, max, curve)))))

  function at(clientX: number) {
    const box = track.current?.getBoundingClientRect()
    if (!box?.width) return
    const u = (clientX - box.left) / box.width
    set(rtl ? 1 - u : u)
  }

  function down(event: ReactPointerEvent) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    track.current?.focus({ preventScroll: true })
    const id = event.pointerId
    at(event.clientX)
    const move = (e: PointerEvent) => { if (e.pointerId === id) at(e.clientX) }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function key(event: KeyboardEvent) {
    const small = 0.01
    const big = 0.1
    const delta: Record<string, number> = {
      ArrowRight: rtl ? -small : small, ArrowUp: small, ArrowLeft: rtl ? small : -small, ArrowDown: -small,
      PageUp: big, PageDown: -big,
    }
    if (event.key === 'Home') set(0)
    else if (event.key === 'End') set(1)
    else if (event.key in delta) set(travel + delta[event.key])
    else return
    event.preventDefault()
  }

  const text = `${fmt(value)} ${unit}`.trim()
  return (
    <div className="sim-slider">
      <div className="sim-slider-head"><span>{label}</span><output dir="ltr">{fmt(value)}<small>{unit}</small></output></div>
      <div
        ref={track}
        className="sim-track"
        role="slider"
        tabIndex={0}
        data-hand-pointer=""
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        aria-orientation="horizontal"
        onPointerDown={down}
        onKeyDown={key}
      >
        <i style={{ width: `${travel * 100}%` }} />
        <b style={{ insetInlineStart: `${travel * 100}%` }} />
      </div>
    </div>
  )
}
