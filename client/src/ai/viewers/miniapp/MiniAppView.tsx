import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Minus, Plus, RotateCcw } from 'lucide-react'
import { compute, defaults, formatNumber, snap, type Control, type MiniAppData, type Ranged } from './compute'
import './miniapp.css'

type Lang = 'en' | 'ar'
type T = (en: string, ar: string) => string
export interface MiniAppViewProps { data: MiniAppData; title: string; lang: Lang }

const decimalsOf = (step: number) => (String(step).split('.')[1] ?? '').length
const show = (v: number, c: Ranged) => formatNumber(v, Math.min(10, decimalsOf(c.step)))
const unitSuffix = (unit?: string) => (!unit ? '' : /^[%°]/.test(unit) ? unit : ` ${unit}`)

/** AI mini-app: glass controls on the left, large live results on the right (stacked when narrow). */
export function MiniAppView({ data, title, lang }: MiniAppViewProps) {
  const t: T = (en, ar) => (lang === 'ar' ? ar : en)
  const [source, setSource] = useState(data)
  const [values, setValues] = useState(() => defaults(data.controls))
  if (source !== data) { setSource(data); setValues(defaults(data.controls)) }
  const results = useMemo(() => compute(data.outputs, values), [data.outputs, values])
  const start = useMemo(() => defaults(data.controls), [data.controls])
  const changed = data.controls.some(c => values[c.id] !== start[c.id])
  const set = (id: string) => (v: number) => setValues(prev => ({ ...prev, [id]: v }))

  return <section className="ma" dir={lang === 'ar' ? 'rtl' : 'ltr'} aria-label={title}>
    <header className="ma-head">
      <div><h2><bdi>{title}</bdi></h2><span>{t('Live mini-app · results update as you change inputs', 'تطبيق مصغّر · تتحدّث النتائج فور تغيير المدخلات')}</span></div>
      <button type="button" className="ma-reset" data-gesture="" disabled={!changed} onClick={() => setValues(start)}>
        <RotateCcw size={14}/>{t('Reset', 'إعادة ضبط')}
      </button>
    </header>
    <div className="ma-body">
      <div className="ma-controls">
        {data.controls.map(c => <Field key={c.id} c={c} value={values[c.id] ?? 0} onChange={set(c.id)} t={t} rtl={lang === 'ar'}/>)}
      </div>
      <div className="ma-outputs" aria-live="polite">
        {results.map((r, i) => <article key={r.id} className={i === 0 ? 'ma-out ma-hero' : 'ma-out'} title={r.value === null ? t('Cannot be calculated for these inputs', 'لا يمكن حسابها لهذه المدخلات') : undefined}>
          <span className="ma-out-label"><bdi>{r.label}</bdi></span>
          <output dir="ltr"><span className="ma-num">{r.text}</span>{r.unit && r.value !== null && <small>{r.unit}</small>}</output>
          <code dir="ltr">= {r.formula}</code>
        </article>)}
      </div>
    </div>
  </section>
}

function Field({ c, value, onChange, t, rtl }: { c: Control; value: number; onChange: (v: number) => void; t: T; rtl: boolean }) {
  const id = useId()
  if (c.type === 'toggle') {
    return <div className="ma-field ma-row">
      <label id={id}><bdi>{c.label}</bdi></label>
      <button type="button" role="switch" className="ma-switch" data-gesture="" aria-checked={value === 1} aria-labelledby={id} onClick={() => onChange(value === 1 ? 0 : 1)}>
        <i/>
      </button>
    </div>
  }
  return <div className="ma-field">
    <label id={id} htmlFor={c.type === 'number' ? `${id}-in` : undefined}><bdi>{c.label}</bdi></label>
    {c.type === 'number' ? <NumberField c={c} value={value} onChange={onChange} t={t} id={id}/> : <Slider c={c} value={value} onChange={onChange} labelId={id} rtl={rtl}/>}
  </div>
}

function NumberField({ c, value, onChange, t, id }: { c: Ranged; value: number; onChange: (v: number) => void; t: T; id: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const parse = (s: string) => (s.trim() ? Number(s.replace(/[,\s]/g, '')) : NaN)
  const commit = (s: string) => { const n = parse(s); if (Number.isFinite(n)) onChange(snap(n, c)); setDraft(null) }
  const nudge = (k: number) => onChange(snap(value + k * c.step, c))
  return <div className="ma-number">
    <button type="button" data-gesture="" disabled={value <= c.min} aria-label={`${t('Decrease', 'إنقاص')} ${c.label}`} onClick={() => nudge(-1)}><Minus size={16}/></button>
    <div className="ma-input">
      <input id={`${id}-in`} inputMode="decimal" dir="ltr" autoComplete="off" spellCheck={false} value={draft ?? show(value, c)}
        aria-describedby={`${id}-range`}
        onFocus={e => { setDraft(String(value)); requestAnimationFrame(() => e.target.select()) }}
        onChange={e => {
          setDraft(e.target.value)
          const n = parse(e.target.value)
          if (Number.isFinite(n) && n >= c.min && n <= c.max) onChange(n)
        }}
        onBlur={e => commit(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.blur() }
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const v = snap(value + (e.key === 'ArrowUp' ? c.step : -c.step), c); onChange(v); setDraft(String(v)) }
          else if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur() }
        }}/>
      {c.unit && <span className="ma-unit">{c.unit}</span>}
    </div>
    <button type="button" data-gesture="" disabled={value >= c.max} aria-label={`${t('Increase', 'زيادة')} ${c.label}`} onClick={() => nudge(1)}><Plus size={16}/></button>
    <span id={`${id}-range`} className="ma-sr">{t(`From ${c.min} to ${c.max}`, `من ${c.min} إلى ${c.max}`)}</span>
  </div>
}

/** Custom slider: hand pointers are synthetic and cannot drive a native range input, and the bubble shows the value. */
function Slider({ c, value, onChange, labelId, rtl }: { c: Ranged; value: number; onChange: (v: number) => void; labelId: string; rtl: boolean }) {
  const track = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const span = c.max - c.min || 1
  const frac = Math.min(1, Math.max(0, (value - c.min) / span))
  const at = (clientX: number) => {
    const r = track.current!.getBoundingClientRect()
    const f = Math.min(1, Math.max(0, (clientX - r.left) / (r.width || 1)))
    return snap(c.min + (rtl ? 1 - f : f) * span, c)
  }
  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const pid = e.pointerId
    if (e.isTrusted) e.currentTarget.setPointerCapture(pid)
    setDragging(true)
    onChange(at(e.clientX))
    const move = (ev: PointerEvent) => { if (ev.pointerId === pid) onChange(at(ev.clientX)) }
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== pid) return
      setDragging(false)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }
  function key(e: KeyboardEvent) {
    const big = Math.max(c.step, (c.max - c.min) / 10)
    const inc = rtl ? 'ArrowLeft' : 'ArrowRight', dec = rtl ? 'ArrowRight' : 'ArrowLeft'
    const next = e.key === inc || e.key === 'ArrowUp' ? value + c.step : e.key === dec || e.key === 'ArrowDown' ? value - c.step
      : e.key === 'PageUp' ? value + big : e.key === 'PageDown' ? value - big : e.key === 'Home' ? c.min : e.key === 'End' ? c.max : null
    if (next === null) return
    e.preventDefault()
    onChange(snap(next, c))
  }
  const text = `${show(value, c)}${unitSuffix(c.unit)}`
  return <div className="ma-slider" data-hand-pointer="" data-dragging={dragging || undefined} role="slider" tabIndex={0}
    aria-labelledby={labelId} aria-valuemin={c.min} aria-valuemax={c.max} aria-valuenow={value} aria-valuetext={text} aria-orientation="horizontal"
    onPointerDown={down} onKeyDown={key} style={{ '--f': frac } as CSSProperties}>
    <div className="ma-track" ref={track}><div className="ma-fill"/></div>
    <div className="ma-thumb"><output className="ma-bubble" dir="ltr">{text}</output></div>
    <div className="ma-ends" aria-hidden="true"><span dir="ltr">{show(c.min, c)}</span><span dir="ltr">{show(c.max, c)}</span></div>
  </div>
}
