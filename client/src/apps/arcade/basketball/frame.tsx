import { recordBest } from '../engine/storage'
// The shell both arcade games share: canvas, fixed-step loop, hands and mouse input, HUD and menus.
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { Crown, Flame, Hand, LogOut, MousePointer2, Pause, Play, RotateCcw, Timer, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { handsStore } from '../../../gestures/store'
import { play, type Sound } from './audio'
import './frame.css'

export type Lang = 'en' | 'ar'
export type Text = readonly [en: string, ar: string]

/** A hand or mouse/touch pointer, in world units (the field is 100 units tall). */
export interface Pointer {
  id: string
  x: number
  y: number
  tipX: number
  tipY: number
  pressed: boolean
  hand: boolean
}

export interface Game {
  reduced: boolean
  readonly score: number
  readonly timeLeft: number
  readonly multiplier: number
  readonly over: boolean
  resize(worldW: number): void
  start(): void
  step(dt: number, pointers: readonly Pointer[]): void
  /** Draw in world units; the context is already scaled to them. `time` in seconds. */
  draw(ctx: CanvasRenderingContext2D, time: number): void
  summary(): { label: Text; value: string }[]
}

export interface GameFrameProps {
  lang: Lang
  onExit: () => void
  id: string
  title: Text
  tagline: Text
  steps: readonly { icon: LucideIcon; text: Text }[]
  icon: LucideIcon
  from: string
  to: string
  multiplier: Text
  create: (sound: Sound) => Game
}

type Phase = 'ready' | 'playing' | 'paused' | 'over'
interface Result { score: number; record: boolean; summary: { label: Text; value: string }[] }
interface Mouse { x: number; y: number; pressed: boolean; moved: number }

const STEP = 1 / 120
const MUTE_KEY = 'beyond.arcade.muted'
// A resting mouse is ignored, so it can't haunt the field while you play with your hands.
const MOUSE_IDLE_MS = 1500

/** A stored non-negative integer, or 0 if it's missing or not trustworthy. */
export function readCount(key: string): number {
  try {
    const value = Number(localStorage.getItem(key) ?? 0)
    return Number.isSafeInteger(value) && value >= 0 ? value : 0
  } catch { return 0 }
}

function write(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* private mode: keep playing without saving */ }
}

/** Canvas text inherits the page direction; numbers like "+3" must stay left-to-right. */
export const textDirection = (text: string): CanvasDirection => /[\u0600-\u06FF]/.test(text) ? 'rtl' : 'ltr'

const reducedMotion = (el: Element | null) =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || !!el?.closest('[data-reduced="true"]')

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

export function GameFrame({ lang, onExit, id, title, tagline, steps, icon: Icon, from, to, multiplier, create }: GameFrameProps) {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const say = (text: Text) => ar ? text[1] : text[0]
  const bestKey = `beyond.arcade.${id}.best`
  const [phase, setPhase] = useState<Phase>('ready')
  const [hud, setHud] = useState({ score: 0, time: 0, multiplier: 1 })
  const [best, setBest] = useState(() => readCount(bestKey))
  const [result, setResult] = useState<Result | null>(null)
  const [muted, setMuted] = useState(() => readCount(MUTE_KEY) === 1)
  const tracking = useSyncExternalStore(handsStore.subscribe, () => handsStore.get().status)
  const root = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const game = useRef<Game | null>(null)
  const phaseRef = useRef<Phase>('ready')
  const mutedRef = useRef(muted)
  const mice = useRef(new Map<number, Mouse>())
  const createGame = useRef(create)

  function go(next: Phase) {
    phaseRef.current = next
    setPhase(next)
    if (next === 'playing') root.current?.focus({ preventScroll: true })
  }

  function start() {
    const current = game.current
    if (!current) return
    current.reduced = reducedMotion(root.current)
    current.start()
    setResult(null)
    if (!mutedRef.current) play('start')
    go('playing')
  }

  function toggleMute() {
    mutedRef.current = !muted
    setMuted(!muted)
    write(MUTE_KEY, muted ? '0' : '1')
  }

  useEffect(() => {
    const view = canvas.current
    const ctx = view?.getContext('2d')
    if (!view || !ctx) return
    const sound: Sound = (name, pitch) => { if (!mutedRef.current) play(name, pitch) }
    const current = createGame.current(sound)
    current.reduced = reducedMotion(view)
    game.current = current
    let raf = 0, last = performance.now(), acc = 0
    let shown = { score: -1, time: -1, multiplier: -1 }

    const pointers = (worldW: number, now: number) => {
      const box = view.getBoundingClientRect()
      const sx = worldW / Math.max(1, box.width), sy = 100 / Math.max(1, box.height)
      const out: Pointer[] = handsStore.get().hands.map(h => ({
        id: h.side, hand: true, pressed: h.pressed,
        x: (h.x - box.left) * sx, y: (h.y - box.top) * sy, tipX: (h.tip.x - box.left) * sx, tipY: (h.tip.y - box.top) * sy,
      }))
      for (const [pointerId, m] of mice.current) {
        if (!m.pressed && now - m.moved > MOUSE_IDLE_MS) continue
        const x = (m.x - box.left) * sx, y = (m.y - box.top) * sy
        out.push({ id: `p${pointerId}`, hand: false, pressed: m.pressed, x, y, tipX: x, tipY: y })
      }
      return out
    }

    const finish = () => {
      const score = current.score
      const previous = readCount(bestKey)
      const record = score > previous
      if (record) write(bestKey, String(score))
      recordBest(id, score) // also shown on the game's Arcade card
      setBest(Math.max(previous, score))
      setResult({ score, record, summary: current.summary() })
      sound('end')
      go('over')
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
      last = now
      const ratio = Math.min(2, devicePixelRatio || 1)
      const w = Math.round(view.clientWidth * ratio), h = Math.round(view.clientHeight * ratio)
      if (!w || !h) return
      if (view.width !== w || view.height !== h) { view.width = w; view.height = h }
      const worldW = 100 * w / h
      current.resize(worldW)
      if (phaseRef.current === 'playing') {
        const input = pointers(worldW, now)
        acc += dt
        while (acc >= STEP) { current.step(STEP, input); acc -= STEP }
        if (current.over) finish()
      } else acc = 0
      ctx.setTransform(h / 100, 0, 0, h / 100, 0, 0)
      current.draw(ctx, now / 1000)
      const next = { score: current.score, time: Math.ceil(current.timeLeft), multiplier: current.multiplier }
      if (next.score !== shown.score || next.time !== shown.time || next.multiplier !== shown.multiplier) {
        shown = next
        setHud(next)
      }
    }
    raf = requestAnimationFrame(frame)

    const hidden = () => { if (document.hidden && phaseRef.current === 'playing') go('paused') }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [bestKey])

  function onPointer(event: PointerEvent<HTMLCanvasElement>) {
    // The hand engine also sends synthetic pointer events here; hands are read from the store instead.
    if (event.nativeEvent.pointerType === 'hand') return
    const map = mice.current
    const { type, pointerId, pointerType } = event
    if (type === 'pointerdown') event.currentTarget.setPointerCapture(pointerId)
    if (type === 'pointercancel' || (type === 'pointerleave' && !map.get(pointerId)?.pressed) || (type === 'pointerup' && pointerType !== 'mouse')) {
      map.delete(pointerId)
      return
    }
    if (type === 'pointerleave') return
    map.set(pointerId, { x: event.clientX, y: event.clientY, pressed: type !== 'pointerup' && event.buttons > 0, moved: performance.now() })
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape') return
    if (phaseRef.current === 'playing') go('paused')
    else if (phaseRef.current === 'paused') go('playing')
    else return
    event.stopPropagation()
    event.preventDefault()
  }

  const handsOn = tracking === 'ready'
  return (
    <div
      ref={root} className="ag" dir={ar ? 'rtl' : 'ltr'} tabIndex={-1} onKeyDown={onKey} data-phase={phase}
      style={{ '--ag-from': from, '--ag-to': to } as CSSProperties}
    >
      <canvas
        ref={canvas} className="ag-canvas" data-hand-pointer="" role="img" aria-label={say(title)}
        onPointerDown={onPointer} onPointerMove={onPointer} onPointerUp={onPointer} onPointerCancel={onPointer} onPointerLeave={onPointer}
      />

      <div className="ag-hud">
        {phase !== 'ready' && <>
          <div className="ag-pill ag-score" aria-label={`${t('Score', 'النقاط')} ${hud.score}`}>
            <span>{t('Score', 'النقاط')}</span><b>{hud.score}</b>
          </div>
          <div className="ag-pill ag-time" data-low={hud.time <= 5} aria-label={`${t('Time left', 'الوقت المتبقي')} ${hud.time}`}>
            <Timer size={16} aria-hidden="true" /><b>{clock(hud.time)}</b>
          </div>
          {hud.multiplier > 1 && (
            <div className="ag-pill ag-multi" key={hud.multiplier}>
              <Flame size={16} aria-hidden="true" /><b>×{hud.multiplier}</b><span>{say(multiplier)}</span>
            </div>
          )}
        </>}
        <span className="ag-spacer" />
        <button
          type="button" className="ag-icon" data-gesture="" onClick={toggleMute}
          aria-label={muted ? t('Turn sound on', 'تشغيل الصوت') : t('Mute sound', 'كتم الصوت')} aria-pressed={muted}
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        {phase === 'playing' && (
          <button type="button" className="ag-icon" data-gesture="" onClick={() => go('paused')} aria-label={t('Pause (Esc)', 'إيقاف مؤقت (Esc)')}>
            <Pause size={20} />
          </button>
        )}
      </div>

      {phase === 'ready' && (
        <div className="ag-overlay">
          <section className="ag-card" aria-label={say(title)}>
            <div className="ag-badge" aria-hidden="true"><Icon size={34} /></div>
            <h2>{say(title)}</h2>
            <p className="ag-tagline">{say(tagline)}</p>
            <ul className="ag-steps">
              {steps.map(({ icon: StepIcon, text }) => <li key={text[0]}><StepIcon size={18} aria-hidden="true" /><span>{say(text)}</span></li>)}
            </ul>
            <p className="ag-input" data-on={handsOn}>
              {handsOn ? <Hand size={16} aria-hidden="true" /> : <MousePointer2 size={16} aria-hidden="true" />}
              {handsOn ? t('Hands tracked: use one hand or both', 'اليدان مُتتبَّعتان: استخدم يدًا واحدة أو كلتيهما')
                : t('Mouse and touch ready. Hands join in when the camera is on.', 'الفأرة واللمس جاهزان. تنضم اليدان عند تشغيل الكاميرا.')}
            </p>
            <div className="ag-actions">
              <button type="button" className="ag-primary" data-gesture="" autoFocus onClick={start}><Play size={20} />{t('Play', 'العب')}</button>
              <button type="button" className="ag-secondary" data-gesture="" onClick={onExit}><LogOut size={18} />{t('Exit', 'خروج')}</button>
            </div>
            {best > 0 && <p className="ag-best"><Crown size={16} aria-hidden="true" />{t('Best', 'أفضل نتيجة')} <b>{best}</b></p>}
          </section>
        </div>
      )}

      {phase === 'paused' && (
        <div className="ag-overlay">
          <section className="ag-card ag-small" aria-label={t('Paused', 'متوقف مؤقتًا')}>
            <h2>{t('Paused', 'متوقف مؤقتًا')}</h2>
            <p className="ag-tagline">{t('Score', 'النقاط')} <b>{hud.score}</b> · {clock(hud.time)}</p>
            <div className="ag-actions ag-stack">
              <button type="button" className="ag-primary" data-gesture="" autoFocus onClick={() => go('playing')}><Play size={20} />{t('Resume', 'متابعة')}</button>
              <button type="button" className="ag-secondary" data-gesture="" onClick={start}><RotateCcw size={18} />{t('Restart', 'إعادة البدء')}</button>
              <button type="button" className="ag-secondary" data-gesture="" onClick={onExit}><LogOut size={18} />{t('Exit', 'خروج')}</button>
            </div>
          </section>
        </div>
      )}

      {phase === 'over' && result && (
        <div className="ag-overlay">
          <section className="ag-card" aria-label={t('Round over', 'انتهت الجولة')}>
            <p className="ag-eyebrow">{t("Time's up", 'انتهى الوقت')}</p>
            <strong className="ag-final" aria-live="polite">{result.score}</strong>
            {result.record
              ? <p className="ag-record"><Crown size={16} aria-hidden="true" />{t('New best score!', 'أفضل نتيجة جديدة!')}</p>
              : <p className="ag-best"><Crown size={16} aria-hidden="true" />{t('Best', 'أفضل نتيجة')} <b>{best}</b></p>}
            <dl className="ag-stats">
              {result.summary.map(({ label, value }) => <div key={label[0]}><dt>{say(label)}</dt><dd>{value}</dd></div>)}
            </dl>
            <div className="ag-actions">
              <button type="button" className="ag-primary" data-gesture="" autoFocus onClick={start}><RotateCcw size={20} />{t('Play again', 'العب مجددًا')}</button>
              <button type="button" className="ag-secondary" data-gesture="" onClick={onExit}><LogOut size={18} />{t('Exit', 'خروج')}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
