import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { ArrowLeft, Hand, MousePointer2, Pause, Play, RotateCcw, SlidersHorizontal, Trophy, Volume2, VolumeX, type LucideIcon } from 'lucide-react'
import { handsStore } from '../../../gestures/store'
import { createSfx } from './sound'
import { readPrefs, savePrefs, type ArcadePrefs } from './storage'

export type Phase = 'menu' | 'play' | 'paused' | 'over'
export type Lang = 'en' | 'ar'

/** Shared state every game needs: phase, saved preferences and sound. */
export function useArcade() {
  const [prefs, setPrefs] = useState(readPrefs)
  const [phase, setPhase] = useState<Phase>('menu')
  const [sfx] = useState(createSfx)
  useEffect(() => { sfx.setMuted(prefs.muted); savePrefs(prefs) }, [prefs, sfx])
  useEffect(() => () => sfx.close(), [sfx])
  return {
    prefs, phase, setPhase, sfx,
    update: (next: Partial<ArcadePrefs>) => setPrefs(p => ({ ...p, ...next })),
  }
}

export interface Choice { value: string; en: string; ar: string }
export interface OptionGroup { en: string; ar: string; value: string; choices: Choice[]; onChange(value: string): void }
export interface Result {
  headline: string
  tone: 'win' | 'lose' | 'even'
  final: string
  stats: { label: string; value: string }[]
  isNew: boolean
}

interface FrameProps {
  lang: Lang
  title: string
  icon: LucideIcon
  colors: [string, string]
  phase: Phase
  rootRef: RefObject<HTMLDivElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  scoreboard: ReactNode
  howTo: string
  options: OptionGroup[]
  result: Result | null
  muted: boolean
  onMute(): void
  onStart(): void
  onPause(): void
  onResume(): void
  onMenu(): void
  onExit(): void
}

function useHands() {
  return useSyncExternalStore(handsStore.subscribe, () => {
    const { status, hands } = handsStore.get()
    return status === 'off' || status === 'error' ? 'off' : hands.map(h => h.side).sort().join(' ')
  })
}

/** The chrome around a game: top bar, canvas stage and the start, pause and game-over panels. */
export function GameFrame(p: FrameProps) {
  const { lang, phase } = p
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const primary = useRef<HTMLButtonElement>(null)
  const hands = useHands()
  const Icon = p.icon

  useEffect(() => {
    if (phase === 'play') p.rootRef.current?.focus({ preventScroll: true })
    else primary.current?.focus({ preventScroll: true })
  }, [phase, p.rootRef])

  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape' || e.key === 'p') {
      if (phase === 'play') { e.preventDefault(); e.stopPropagation(); p.onPause() }
      else if (phase === 'paused' && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); p.onResume() }
    }
    if (phase === 'play' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault()
  }

  const handLabel = hands === 'off'
    ? t('Hand tracking is off: use the mouse, touch or keys', 'تتبع اليدين متوقف: استخدم الفأرة أو اللمس أو المفاتيح')
    : hands === '' ? t('Raise a hand in front of the camera', 'ارفع يدك أمام الكاميرا')
      : hands === 'left right' ? t('Both hands tracked', 'اليدان مرصودتان')
        : hands === 'left' ? t('Left hand tracked', 'اليد اليسرى مرصودة') : t('Right hand tracked', 'اليد اليمنى مرصودة')
  const panel = (children: ReactNode, label: string) =>
    <div className="arc-overlay" role="dialog" aria-modal="false" aria-label={label} dir={lang === 'ar' ? 'rtl' : 'ltr'}><div className="arc-panel">{children}</div></div>

  return (
    <div ref={p.rootRef} className="arc-game" dir={lang === 'ar' ? 'rtl' : 'ltr'} tabIndex={-1} onKeyDown={keys}
      style={{ '--from': p.colors[0], '--to': p.colors[1] } as CSSProperties} data-phase={phase}>
      <header className="arc-hud">
        <button type="button" className="arc-icon-button" data-gesture="" onClick={p.onExit} aria-label={t('Back to Arcade', 'العودة إلى الأركيد')} title={t('Back to Arcade', 'العودة إلى الأركيد')}>
          <ArrowLeft size={20} className="arc-flip" />
        </button>
        <div className="arc-scoreboard" dir="ltr" aria-live="polite">{p.scoreboard}</div>
        <div className="arc-hud-end">
          <span className="arc-hands" data-hands={hands} role="status" title={handLabel} aria-label={handLabel}>
            {hands === 'off' ? <MousePointer2 size={17} /> : <Hand size={17} />}
            <i data-side="left" data-on={hands.includes('left')} /><i data-side="right" data-on={hands.includes('right')} />
          </span>
          <button type="button" className="arc-icon-button" data-gesture="" onClick={p.onMute} aria-pressed={!p.muted}
            aria-label={p.muted ? t('Turn sound on', 'تشغيل الصوت') : t('Turn sound off', 'إيقاف الصوت')} title={p.muted ? t('Sound off', 'الصوت متوقف') : t('Sound on', 'الصوت يعمل')}>
            {p.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          <button type="button" className="arc-icon-button" data-gesture="" disabled={phase !== 'play'} onClick={p.onPause} aria-label={t('Pause (Esc)', 'إيقاف مؤقت (Esc)')} title={t('Pause (Esc)', 'إيقاف مؤقت (Esc)')}>
            <Pause size={19} />
          </button>
        </div>
      </header>
      <div className="arc-stage" dir="ltr">
        <canvas ref={p.canvasRef} className="arc-canvas" data-hand-pointer="" aria-label={p.title} role="img" />
        {phase === 'menu' && panel(<>
          <div className="arc-panel-title"><span className="arc-orb"><Icon size={24} /></span><h2>{p.title}</h2></div>
          <p className="arc-howto">{p.howTo}</p>
          {p.options.map(group => (
            <div className="arc-option" key={group.en}>
              <span id={`arc-${group.en}`}>{t(group.en, group.ar)}</span>
              <div role="group" aria-labelledby={`arc-${group.en}`} className="arc-segments">
                {group.choices.map(c => (
                  <button key={c.value} type="button" aria-pressed={group.value === c.value} data-gesture=""
                    onClick={() => group.onChange(c.value)}>{t(c.en, c.ar)}</button>
                ))}
              </div>
            </div>
          ))}
          <div className="arc-actions">
            <button ref={primary} type="button" className="arc-primary" data-gesture="" onClick={p.onStart}><Play size={18} />{t('Play', 'ابدأ')}</button>
          </div>
        </>, p.title)}
        {phase === 'paused' && panel(<>
          <h2>{t('Paused', 'متوقف مؤقتًا')}</h2>
          <p className="arc-howto">{p.howTo}</p>
          <div className="arc-actions">
            <button ref={primary} type="button" className="arc-primary" data-gesture="" onClick={p.onResume}><Play size={18} />{t('Resume', 'متابعة')}</button>
            <button type="button" className="arc-secondary" data-gesture="" onClick={p.onStart}><RotateCcw size={17} />{t('Restart', 'إعادة')}</button>
            <button type="button" className="arc-secondary" data-gesture="" onClick={p.onMenu}><SlidersHorizontal size={17} />{t('Options', 'الخيارات')}</button>
          </div>
        </>, t('Paused', 'متوقف مؤقتًا'))}
        {phase === 'over' && p.result && panel(<>
          <h2 className="arc-headline" data-tone={p.result.tone}>{p.result.headline}</h2>
          <div className="arc-final" dir="ltr">{p.result.final}</div>
          {p.result.isNew && <div className="arc-new"><Trophy size={15} />{t('New best!', 'رقم قياسي جديد!')}</div>}
          {p.result.stats.length > 0 && <dl className="arc-stats">
            {p.result.stats.map(s => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}
          </dl>}
          <div className="arc-actions">
            <button ref={primary} type="button" className="arc-primary" data-gesture="" onClick={p.onStart}><RotateCcw size={18} />{t('Play again', 'العب مجددًا')}</button>
            <button type="button" className="arc-secondary" data-gesture="" onClick={p.onMenu}><SlidersHorizontal size={17} />{t('Options', 'الخيارات')}</button>
            <button type="button" className="arc-secondary" data-gesture="" onClick={p.onExit}><ArrowLeft size={17} className="arc-flip" />{t('Arcade', 'الأركيد')}</button>
          </div>
        </>, p.result.headline)}
      </div>
    </div>
  )
}
