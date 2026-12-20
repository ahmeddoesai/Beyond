import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Pause, Play, RotateCcw, SlidersHorizontal, StepForward } from 'lucide-react'
import { SimulationData as Schema } from '@beyond/shared'
import { fit, fmt, paint, roundSig, type Layout, type Run } from './draw'
import {
  orbitFacts, pendulumFacts, projectileFacts, springFacts, system,
  type Model, type Outcome, type SimulationData, type System,
} from './physics'
import { Slider, type Curve } from './Slider'
import './simulation.css'

type Lang = 'en' | 'ar'
interface Props { data: SimulationData; title: string; lang: Lang }

/** A new artifact starts a fresh run. */
export function SimulationView(props: Props) {
  return <Simulation key={JSON.stringify(props.data)} {...props} />
}

/** Slider bounds come straight from the shared schema, so they can never disagree with validation. */
const LIMITS: Record<string, Record<string, readonly [number, number]>> = Object.fromEntries(
  Schema.options.map((o) => [
    o.shape.model.value,
    Object.fromEntries(Object.entries(o.shape.params.shape).map(([k, v]) => [k, [v.minValue ?? 0, v.maxValue ?? 1] as const])),
  ]),
)

interface Field { key: string; en: string; ar: string; unit: string; curve: Curve; round: (v: number) => number }
const sig = (v: number) => roundSig(v, 3)
const whole = (v: number) => Math.round(v)
const FIELDS: Record<Model, Field[]> = {
  projectile: [
    { key: 'speed', en: 'Launch speed', ar: 'سرعة الإطلاق', unit: 'm/s', curve: 'sqrt', round: sig },
    { key: 'angleDeg', en: 'Launch angle', ar: 'زاوية الإطلاق', unit: '°', curve: 'linear', round: whole },
    { key: 'gravity', en: 'Gravity', ar: 'الجاذبية', unit: 'm/s²', curve: 'log', round: sig },
  ],
  pendulum: [
    { key: 'length', en: 'Length', ar: 'الطول', unit: 'm', curve: 'log', round: sig },
    { key: 'angleDeg', en: 'Start angle', ar: 'زاوية البداية', unit: '°', curve: 'linear', round: whole },
    { key: 'gravity', en: 'Gravity', ar: 'الجاذبية', unit: 'm/s²', curve: 'log', round: sig },
    { key: 'damping', en: 'Damping', ar: 'التخميد', unit: '1/s', curve: 'sqrt', round: (v) => roundSig(v, 2) },
  ],
  spring: [
    { key: 'mass', en: 'Mass', ar: 'الكتلة', unit: 'kg', curve: 'log', round: sig },
    { key: 'stiffness', en: 'Stiffness', ar: 'الصلابة', unit: 'N/m', curve: 'log', round: sig },
    { key: 'damping', en: 'Damping', ar: 'التخميد', unit: 'N·s/m', curve: 'sqrt', round: (v) => roundSig(v, 2) },
    { key: 'displacement', en: 'Start displacement', ar: 'الإزاحة الابتدائية', unit: 'm', curve: 'signed-sqrt', round: sig },
  ],
  orbit: [
    { key: 'centralMass', en: 'Central body μ = GM', ar: 'الجسم المركزي μ = GM', unit: 'm³/s²', curve: 'log', round: sig },
    { key: 'radius', en: 'Start radius', ar: 'نصف القطر الابتدائي', unit: 'm', curve: 'log', round: sig },
    { key: 'speed', en: 'Start speed', ar: 'السرعة الابتدائية', unit: 'm/s', curve: 'sqrt', round: sig },
  ],
}

const GRAVITY: [string, string, number][] = [['Earth', 'الأرض', 9.81], ['Moon', 'القمر', 1.62], ['Mars', 'المريخ', 3.71], ['Jupiter', 'المشتري', 24.79]]

/** Real seconds one cycle should take on screen; within 2× of that, time runs at its true rate. */
const PACE: Record<Model, number> = { projectile: 3, pendulum: 2.2, spring: 1.8, orbit: 7 }
const SPEEDS = [0.25, 0.5, 1, 2, 4]
const MAX_STEPS = 6000

function withParam(data: SimulationData, key: string, value: number) {
  return { ...data, params: { ...data.params, [key]: value } } as SimulationData
}

function pace(sys: System, model: Model) {
  const ratio = sys.cycle / PACE[model]
  return ratio > 0.5 && ratio < 2 ? 1 : ratio
}

interface Live extends Run {
  sys: System | null
  acc: number
  since: number
  every: number
  outcome: Outcome
  scale: number
  e0: number
  grab: SimulationData | null
  drag: Layout['drag'] | null
  layout: Layout | null
  step: boolean
}

interface Snapshot { time: number; s: number[]; outcome: Outcome; energy: number; e0: number }

function Simulation({ data, title, lang }: Props) {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const rtl = lang === 'ar'
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const helpId = useId()
  const [params, setParams] = useState(data)
  const [playing, setPlaying] = useState(true)
  const [speedIndex, setSpeedIndex] = useState(2)
  const [panel, setPanel] = useState<boolean | null>(null)
  const [size, setSize] = useState({ w: 600, h: 500 })
  const sys = useMemo(() => system(params), [params])
  const rate = pace(sys, params.model) * SPEEDS[speedIndex]
  // What the screen can actually show: at most MAX_STEPS steps per frame at about 60 frames a second.
  const shown = Math.min(rate, MAX_STEPS * sys.h * 60)
  const [snap, setSnap] = useState<Snapshot>({ time: 0, s: sys.start, outcome: 'running', energy: sys.energy(sys.start), e0: sys.energy(sys.start) })

  const live = useRef<Live>({
    sys: null, s: sys.start, time: 0, trail: [], acc: 0, since: 0, every: 1, outcome: 'running',
    scale: 0, e0: 0, grab: null, drag: null, layout: null, step: false,
  })
  const latest = useRef({ params, sys, playing, rate, lang })
  const kick = useRef(() => {})

  useEffect(() => {
    latest.current = { params, sys, playing, rate, lang }
    kick.current()
  })

  // Start paused when motion is reduced; the person can still press play.
  useEffect(() => {
    const el = root.current
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || el?.closest('[data-reduced="true"]')) setPlaying(false)
  }, [])

  useEffect(() => {
    const found = canvas.current
    const el = root.current
    const pen = found?.getContext('2d')
    if (!found || !el || !pen) return
    const cv: HTMLCanvasElement = found
    const ctx: CanvasRenderingContext2D = pen
    const raw = getComputedStyle(el).getPropertyValue('--accent').trim()
    const accent = /^#[0-9a-f]{6}$/i.test(raw) ? raw : '#f5a97f'
    let raf = 0
    let last = 0
    let width = 0
    let height = 0
    let dpr = 1
    let onScreen = true
    let snapAt = 0
    let snapKey = ''
    let reshape = true

    function reset(run: Live, s: System) {
      Object.assign(run, { sys: s, s: s.start, time: 0, trail: [[0, ...s.start]], acc: 0, since: 0, outcome: 'running', e0: s.energy(s.start) })
      run.every = Math.max(1, Math.round(s.cycle / s.h / 300))
    }

    function advance(run: Live, s: System, seconds: number) {
      run.acc += seconds
      let n = 0
      while (run.acc >= s.h && n < MAX_STEPS) {
        const step = s.step(run.s)
        run.s = step.s
        run.time += step.dt
        run.acc -= s.h
        n++
        const ended = step.outcome !== 'running'
        if (++run.since >= run.every || ended) {
          run.since = 0
          run.trail.push([run.time, ...run.s])
          if (run.trail.length > 900) run.trail.splice(0, run.trail.length - 900)
        }
        if (ended) {
          run.outcome = step.outcome
          run.acc = 0
          break
        }
      }
      // Too stiff to keep up at this pace: show true physics, just slower.
      if (n >= MAX_STEPS) run.acc = 0
    }

    function frame(now: number) {
      raf = 0
      const L = latest.current
      const run = live.current
      if (run.sys !== L.sys) reset(run, L.sys)
      const dt = last ? Math.min(now - last, 50) / 1000 : 0
      last = now
      let busy = !!run.grab
      if (run.outcome === 'running' && !run.grab) {
        if (L.playing) {
          advance(run, L.sys, dt * L.rate)
          busy = true
        } else if (run.step) advance(run, L.sys, L.rate / 30)
      }
      run.step = false
      if (width < 8 || height < 8) return

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const top = (strip.current?.offsetHeight ?? 0) + 14
      const bottom = (bar.current?.offsetHeight ?? 0) + 18
      const area = { x: 0, y: top, w: width, h: Math.max(60, height - top - bottom) }
      const want = fit(area, run.grab ?? L.params)
      if (!run.grab) {
        if (!run.scale || reshape) run.scale = want
        else if (Math.abs(run.scale - want) > want * 1e-3) {
          run.scale += (want - run.scale) * (1 - Math.exp(-dt * 7))
          busy = true
        } else run.scale = want
      }
      reshape = false
      const tr = (en: string, ar: string) => (L.lang === 'ar' ? ar : en)
      run.layout = paint({ ctx: ctx!, area, accent, t: tr, grab: run.grab }, L.params, run, run.scale, L.sys.cycle)

      // Readouts refresh about ten times a second, and only when something changed.
      const key = `${run.time}|${run.outcome}|${run.e0}|${run.s.join()}`
      if (key !== snapKey && (now - snapAt > 90 || !busy)) {
        snapAt = now
        snapKey = key
        setSnap({ time: run.time, s: run.s, outcome: run.outcome, energy: L.sys.energy(run.s), e0: run.e0 })
      }
      if (busy) schedule()
      else last = 0
    }

    function schedule() {
      if (!raf && onScreen && !document.hidden) raf = requestAnimationFrame(frame)
    }
    kick.current = schedule

    const resize = new ResizeObserver(() => {
      const box = cv.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = box.width
      height = box.height
      cv.width = Math.max(1, Math.round(width * dpr))
      cv.height = Math.max(1, Math.round(height * dpr))
      reshape = true
      const outer = el.getBoundingClientRect()
      setSize({ w: outer.width, h: outer.height })
      schedule()
    })
    resize.observe(cv)
    resize.observe(el)
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      if (onScreen) schedule()
    })
    visible.observe(cv)
    const wake = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; last = 0 } else schedule() }
    document.addEventListener('visibilitychange', wake)

    // Drag the ball, bob, mass or satellite. Hand pointers are synthetic: never captured.
    let pointer: number | null = null
    const local = (e: PointerEvent) => {
      const box = cv.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }
    function near(e: PointerEvent) {
      const h = live.current.layout?.handle
      if (!h) return false
      const { x, y } = local(e)
      return Math.hypot(x - h.x, y - h.y) < (e.pointerType === 'mouse' ? 22 : 40)
    }
    function down(e: PointerEvent) {
      if (pointer !== null || (e.pointerType === 'mouse' && e.button !== 0) || !near(e)) return
      e.preventDefault()
      pointer = e.pointerId
      const run = live.current
      run.grab = latest.current.params
      run.drag = run.layout?.drag ?? null
      cv.dataset.dragging = 'true'
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
      schedule()
    }
    function move(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      const { x, y } = local(e)
      const next = live.current.drag?.(x, y)
      if (next) setParams(next)
    }
    function up(e: PointerEvent) {
      if (e.pointerId !== pointer) return
      pointer = null
      live.current.grab = null
      live.current.drag = null
      delete cv.dataset.dragging
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      schedule()
    }
    function hover(e: PointerEvent) {
      if (pointer === null && e.pointerType === 'mouse') cv.style.cursor = near(e) ? 'grab' : ''
    }
    cv.addEventListener('pointerdown', down)
    cv.addEventListener('pointermove', hover)

    schedule()
    return () => {
      cancelAnimationFrame(raf)
      kick.current = () => {}
      resize.disconnect()
      visible.disconnect()
      document.removeEventListener('visibilitychange', wake)
      cv.removeEventListener('pointerdown', down)
      cv.removeEventListener('pointermove', hover)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  function restart(play: boolean) {
    live.current.sys = null
    if (play) setPlaying(true)
    kick.current()
  }

  function step() {
    setPlaying(false)
    live.current.step = true
    kick.current()
  }

  function keys(event: KeyboardEvent) {
    if (event.target !== event.currentTarget) return
    if (event.key === ' ' || event.key === 'k') setPlaying(!playing)
    else if (event.key === 'r' || event.key === 'Home') restart(false)
    else if (event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') || event.key === '.') step()
    else return
    event.preventDefault()
  }

  const finished = snap.outcome !== 'running'
  const chips = readouts(params, snap, t)
  const wide = size.w >= 760
  const compact = size.h < 470 || size.w < 380
  const showPanel = wide || (panel ?? !compact)
  const rateText = shown === 1 ? t('Real time', 'الزمن الحقيقي') : t(`Time ×${fmt(shown, 2)}`, `الزمن ×${fmt(shown, 2)}`)
  const values: Record<string, number> = params.params
  const limits = LIMITS[params.model]
  const orbit = params.model === 'orbit' ? orbitFacts(params.params) : null

  return (
    <div ref={root} className="sim" dir={rtl ? 'rtl' : 'ltr'} data-wide={wide} data-panel={showPanel}>
      <div className="sim-stage">
        <canvas
          ref={canvas}
          className="sim-canvas"
          data-hand-pointer=""
          tabIndex={0}
          role="application"
          aria-roledescription={t('simulation', 'محاكاة')}
          aria-label={`${title}: ${modelName(params.model, t)}`}
          aria-describedby={helpId}
          onKeyDown={keys}
        />
        <p id={helpId} className="sim-sr">
          {t('Space plays or pauses, R restarts, the right arrow steps. Drag the highlighted object to change the starting conditions.',
            'المسافة للتشغيل أو الإيقاف، وR لإعادة البدء، والسهم للتقدّم خطوة. اسحب الجسم المميّز لتغيير شروط البداية.')}
          {' '}{chips.map((c) => `${c.label} ${c.value} ${c.unit}`).join(', ')}
        </p>
        <div ref={strip} className="sim-strip" aria-hidden>
          <span className="sim-chip sim-rate">{rateText}</span>
          {chips.map((c) => (
            <span key={c.label} className="sim-chip" data-kind={c.kind}>
              <small>{c.label}</small><bdi dir="ltr"><b>{c.value}</b>{c.unit && <em>{c.unit}</em>}</bdi>
            </span>
          ))}
        </div>
        {finished && (
          <div className="sim-outcome" role="status">
            <span>{outcomeText(params, snap, t)}</span>
            <button type="button" data-gesture="" onClick={() => restart(true)}><RotateCcw size={14} aria-hidden />{t('Replay', 'إعادة')}</button>
          </div>
        )}
        <div ref={bar} className="sim-bar" role="toolbar" aria-label={t('Simulation controls', 'عناصر التحكم بالمحاكاة')}>
          <button type="button" data-gesture="" title={t('Restart', 'إعادة البدء')} aria-label={t('Restart', 'إعادة البدء')} onClick={() => restart(false)}><RotateCcw size={16} aria-hidden /></button>
          <button type="button" data-gesture="" className="sim-play" title={playing ? t('Pause', 'إيقاف مؤقت') : t('Play', 'تشغيل')} aria-label={playing ? t('Pause', 'إيقاف مؤقت') : t('Play', 'تشغيل')}
            onClick={() => (finished ? restart(true) : setPlaying(!playing))}>
            {playing && !finished ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
          </button>
          <button type="button" data-gesture="" title={t('Step', 'خطوة')} aria-label={t('Step', 'خطوة')} onClick={step} disabled={finished}>
            <StepForward size={16} aria-hidden className="sim-flip" />
          </button>
          <span className="sim-divider" aria-hidden />
          <button type="button" data-gesture="" className="sim-speed" title={t('Playback speed', 'سرعة العرض')} aria-label={`${t('Playback speed', 'سرعة العرض')} ${SPEEDS[speedIndex]}×`}
            onClick={() => setSpeedIndex((speedIndex + 1) % SPEEDS.length)}>
            {SPEEDS[speedIndex]}×
          </button>
          {!wide && (
            <button type="button" data-gesture="" title={t('Adjust', 'ضبط')} aria-label={t('Adjust', 'ضبط')} aria-pressed={showPanel} onClick={() => setPanel(!showPanel)}>
              <SlidersHorizontal size={16} aria-hidden />
            </button>
          )}
        </div>
      </div>

      {showPanel && (
        <div className="sim-panel" role="group" aria-label={t('Starting conditions', 'شروط البداية')}>
          {FIELDS[params.model].map((f) => {
            const [min, schemaMax] = limits[f.key]
            // Speeds far past escape velocity only fling the satellite away: keep the useful range in reach.
            const max = orbit && f.key === 'speed' ? Math.min(schemaMax, Math.max(orbit.escape * 1.6, values.speed * 1.05, 1)) : schemaMax
            return (
              <Slider key={f.key} label={t(f.en, f.ar)} unit={f.unit} value={values[f.key]} min={min} max={max} curve={f.curve} round={f.round} rtl={rtl}
                onChange={(v) => setParams(withParam(params, f.key, v))} />
            )
          })}
          {'gravity' in params.params && (
            <div className="sim-presets" role="group" aria-label={t('Gravity presets', 'جاذبية جاهزة')}>
              {GRAVITY.map(([en, ar, g]) => (
                <button key={en} type="button" data-gesture="" aria-pressed={values.gravity === g} onClick={() => setParams(withParam(params, 'gravity', g))}>{t(en, ar)}</button>
              ))}
            </div>
          )}
          {orbit && (
            <div className="sim-presets" role="group" aria-label={t('Speed presets', 'سرعات جاهزة')}>
              <button type="button" data-gesture="" onClick={() => setParams(withParam(params, 'speed', roundSig(orbit.circular, 4)))}>{t('Circular orbit', 'مدار دائري')}</button>
              <button type="button" data-gesture="" onClick={() => setParams(withParam(params, 'speed', roundSig(orbit.circular * 1.25, 4)))}>{t('Ellipse', 'قطع ناقص')}</button>
              <button type="button" data-gesture="" onClick={() => setParams(withParam(params, 'speed', roundSig(Math.min(orbit.escape * 1.05, 1e4), 4)))}>{t('Escape', 'إفلات')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function modelName(model: Model, t: (en: string, ar: string) => string) {
  return { projectile: t('Projectile motion', 'حركة المقذوفات'), pendulum: t('Pendulum', 'البندول'), spring: t('Mass on a spring', 'كتلة على نابض'), orbit: t('Orbit', 'المدار') }[model]
}

interface Chip { label: string; value: string; unit: string; kind: 'live' | 'fact' }

function readouts(data: SimulationData, snap: Snapshot, t: (en: string, ar: string) => string): Chip[] {
  const live = (label: string, value: number, unit: string): Chip => ({ label, value: fmt(value), unit, kind: 'live' })
  const fact = (label: string, value: string, unit = ''): Chip => ({ label, value, unit, kind: 'fact' })
  const s = snap.s
  const change = snap.e0 !== 0 ? ((snap.energy - snap.e0) / Math.abs(snap.e0)) * 100 : 0
  const energy = (unit: string): Chip => ({
    label: t('Energy', 'الطاقة'),
    value: `${fmt(snap.energy)} (${Math.abs(change) < 0.005 ? '±' : change > 0 ? '+' : '−'}${Math.abs(change).toFixed(Math.abs(change) < 10 ? 2 : 0)}%)`,
    unit,
    kind: 'live',
  })
  const time = live(t('Time', 'الزمن'), snap.time, 's')
  switch (data.model) {
    case 'projectile': {
      const f = projectileFacts(data.params)
      return [time, live(t('Distance', 'المسافة'), s[0], 'm'), live(t('Height', 'الارتفاع'), s[1], 'm'), live(t('Speed', 'السرعة'), Math.hypot(s[2], s[3]), 'm/s'),
        fact(t('Range', 'المدى'), fmt(f.range), 'm'), fact(t('Apex', 'القمة'), fmt(f.apex), 'm'), fact(t('Flight', 'زمن الطيران'), fmt(f.flightTime), 's')]
    }
    case 'pendulum': {
      const f = pendulumFacts(data.params)
      return [time, live('θ', Math.atan2(Math.sin(s[0]), Math.cos(s[0])) * (180 / Math.PI), '°'), live('ω', s[1], 'rad/s'), energy('J/kg'),
        fact(t('Period', 'الدور'), fmt(f.period), 's'), fact(t('Small-angle', 'زاوية صغيرة'), fmt(f.smallAnglePeriod), 's')]
    }
    case 'spring': {
      const f = springFacts(data.params)
      const regime = { undamped: t('undamped', 'بلا تخميد'), under: t('underdamped', 'تخميد ناقص'), critical: t('critical', 'تخميد حرج'), over: t('overdamped', 'تخميد زائد') }[f.regime]
      return [time, live('x', s[0], 'm'), live('v', s[1], 'm/s'), energy('J'),
        fact(t('Period', 'الدور'), f.period ? fmt(f.period) : '—', f.period ? 's' : ''), fact('ζ', `${fmt(f.zeta)} · ${regime}`)]
    }
    case 'orbit': {
      const f = orbitFacts(data.params)
      return [time, live('r', Math.hypot(s[0], s[1]), 'm'), live(t('Speed', 'السرعة'), Math.hypot(s[2], s[3]), 'm/s'), energy('J/kg'),
        fact(t('Eccentricity', 'اللامركزية'), fmt(f.eccentricity)),
        f.period ? fact(t('Period', 'الدور'), fmt(f.period), 's') : fact(t('Path', 'المسار'), t('unbound', 'غير مقيّد'))]
    }
  }
}

function outcomeText(data: SimulationData, snap: Snapshot, t: (en: string, ar: string) => string) {
  if (snap.outcome === 'landed') return t(`Landed ${fmt(snap.s[0])} m away after ${fmt(snap.time)} s`, `هبط على بعد ${fmt(snap.s[0])} م بعد ${fmt(snap.time)} ث`)
  if (snap.outcome === 'impact') return t('Impact: the satellite hit the central body', 'اصطدام: ارتطم القمر بالجسم المركزي')
  if (snap.outcome === 'escaped') return t('Escaped: it has enough energy to leave for good', 'إفلات: لديه طاقة كافية للابتعاد نهائيًا')
  return data.model
}
