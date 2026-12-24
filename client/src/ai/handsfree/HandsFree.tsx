import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import { Check, Mic, MicOff, X } from 'lucide-react'
import { transcribe } from '../api'
import type { Lang, SpokenQuestion } from '../types'
import { createEngine } from './engine'
import { heard, rescue, TRANSCRIBE_MS } from './session'
import type { Engine, EngineEvent, EngineProblem } from './types'
import { naming } from './word'
import './handsfree.css'

type Question = Extract<EngineEvent, { type: 'question' }>
type Phase = 'idle' | 'activated' | 'listening' | 'transcribing' | 'thinking' | 'answering' | 'ready' | 'notice'
type MicState = 'starting' | 'on' | 'blocked' | EngineProblem

interface Props {
  lang: Lang
  word: string
  /** A reply is on its way or the manual microphone is in use. */
  hold: boolean
  ask: (text: string, signal: AbortSignal) => Promise<Parameters<SpokenQuestion['done']>[0]>
  turnOff: () => void
}

/** Phases that move on by themselves. */
const NEXT: Partial<Record<Phase, [Phase, number]>> = {
  activated: ['listening', 600], answering: ['ready', 1_800], ready: ['idle', 2_600], notice: ['idle', 7_000],
}
const SAY = ['Say “Beyond” and your question', 'قل «Beyond» ثم سؤالك'] as const
const PHASES: Record<Exclude<Phase, 'notice'>, readonly [string, string]> = {
  idle: SAY, ready: SAY,
  activated: ['Listening…', 'أستمع…'], listening: ['Listening…', 'أستمع…'],
  transcribing: ['Got it', 'فهمت'], thinking: ['Thinking…', 'أفكّر…'],
  answering: ['Answer ready', 'الإجابة جاهزة'],
}
const MICS: Record<Exclude<MicState, 'on'>, readonly [string, string]> = {
  starting: ['Getting ready to listen…', 'جارٍ الاستعداد للاستماع…'],
  blocked: ['Click anywhere to start listening', 'انقر في أي مكان لبدء الاستماع'],
  denied: ['Microphone blocked. Allow it in the address bar.', 'الميكروفون محظور. اسمح به من شريط العنوان.'],
  no_mic: ['No microphone found. Connect one.', 'لم يُعثر على ميكروفون. وصّل واحدًا.'],
  unsupported: ['This browser can’t listen for “Beyond”. Use the mic in Beyond AI.', 'لا يدعم هذا المتصفح النداء الصوتي. استخدم ميكروفون بيوند الذكي.'],
  lost: ['Microphone disconnected. Listening resumes when it’s back.', 'انقطع الميكروفون. يُستأنف الاستماع عند عودته.'],
  failed: ['Voice couldn’t start.', 'تعذّر تشغيل الصوت.'],
}
const hearing = (phase: Phase) => phase === 'activated' || phase === 'listening'

/** Wake word → question → Beyond AI, without a click. Shows its state in the status bar. */
export default function HandsFree({ lang, word, hold, ask, turnOff }: Props) {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const [mic, setMic] = useState<MicState>('starting')
  const [phase, setPhase] = useState<Phase>('idle')
  const [words, setWords] = useState('')
  /** The microphone opens before the models are ready to listen. */
  const [opened, setOpened] = useState(false)
  const mark = useRef<HTMLButtonElement>(null)
  const engine = useRef<Engine | null>(null)
  const request = useRef<AbortController | null>(null)
  const asking = phase === 'transcribing' || phase === 'thinking'
  const active = hearing(phase) || asking

  function cancel() {
    request.current?.abort()
    request.current = null
    engine.current?.cancel()
    setPhase('idle')
  }
  function finish(next: Phase, text?: string) {
    request.current = null
    if (text) setWords(text)
    setPhase(next)
  }

  async function answer({ text, paused, audio }: Question) {
    const { signal } = request.current = new AbortController()
    // The on-device recogniser only knows English.
    const guess = ar ? '' : text
    setWords(guess)
    setPhase('transcribing')
    let plan: ReturnType<typeof heard>
    try {
      const reply = await transcribe(lang, { audio }, AbortSignal.any([signal, AbortSignal.timeout(TRANSCRIBE_MS)]))
      plan = heard(reply.text, guess, lang, paused, word)
    } catch (error) {
      if (signal.aborted) return
      plan = rescue(error, guess, lang)
    }
    if (signal.aborted) return
    if (!plan) return finish('idle')
    if ('notice' in plan) return finish('notice', plan.notice)
    setWords(plan.text)
    setPhase('thinking')
    const outcome = await ask(plan.text, signal)
    if (signal.aborted) return
    if (outcome === 'failed') finish('notice', t('No answer this time. Beyond AI shows why.', 'لا إجابة هذه المرة. يوضح بيوند الذكي السبب.'))
    else finish(outcome === 'answered' ? 'answering' : 'idle')
  }

  const onEvent = useEffectEvent((event: EngineEvent) => {
    switch (event.type) {
      case 'starting': setMic('starting'); break
      case 'ready': setMic('on'); setPhase(p => p === 'idle' ? 'ready' : p); break
      case 'blocked': case 'problem':
        // Half a question must not carry on unseen once there is sound again.
        engine.current?.cancel()
        setMic(event.type === 'blocked' ? 'blocked' : event.code)
        setPhase(p => hearing(p) || p === 'ready' ? 'idle' : p)
        break
      case 'dropped': setPhase(p => hearing(p) ? 'idle' : p); break
      case 'heard': if (!ar && !request.current) setWords(event.text); break
      case 'wake':
        // Beyond reading a typed answer aloud must not wake itself.
        if (window.speechSynthesis?.speaking) engine.current?.cancel()
        else if (!request.current) { setWords(''); setPhase('activated') }
        break
      case 'question': if (!request.current) void answer(event)
    }
  })
  /** Give up on a question that has not been asked yet; one already with Beyond AI carries on. */
  const interrupt = useEffectEvent(() => { if (hearing(phase) || phase === 'transcribing') cancel() })

  useEffect(() => {
    const current = engine.current = createEngine(event => onEvent(event), lang, word)
    const sync = () => {
      if (!document.hidden) return current.open()
      interrupt()
      current.close()
      setMic('starting')
    }
    const leave = () => current.close()
    sync()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pagehide', leave)
      request.current?.abort()
      request.current = null
      current.dispose()
      engine.current = null
    }
  }, [lang, word])
  useEffect(() => {
    if (mic !== 'starting') return
    const id = setInterval(() => setOpened(Boolean(engine.current?.analyser)), 200)
    return () => { clearInterval(id); setOpened(false) }
  }, [mic])
  const quiet = hold || asking
  useEffect(() => { engine.current?.listen(!quiet) }, [quiet])
  useEffect(() => { if (hold) interrupt() }, [hold])
  useEffect(() => {
    const next = NEXT[phase]
    if (!next) return
    const id = setTimeout(() => setPhase(next[0]), next[1])
    return () => clearTimeout(id)
  }, [phase])
  const onEscape = useEffectEvent((event: KeyboardEvent) => { if (event.key === 'Escape') cancel() })
  useEffect(() => {
    if (!active) return
    const key = (event: KeyboardEvent) => onEscape(event)
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [active])

  const trouble = phase === 'idle' && mic !== 'on'
  const label = phase === 'notice' ? '' : naming((trouble ? MICS[mic] : PHASES[phase])[ar ? 1 : 0], word)
  const question = phase === 'idle' || phase === 'ready' ? '' : words
  const showing = active || phase === 'answering'
  const off = showing ? t('Microphone on', 'الميكروفون يعمل')
    : mic === 'on' ? t('Microphone on. Turn off Voice Activation', 'الميكروفون يعمل. إيقاف التنشيط الصوتي')
    : opened ? t('Microphone on, getting ready. Turn off Voice Activation', 'الميكروفون يعمل ويستعد. إيقاف التنشيط الصوتي')
    : t('Turn off Voice Activation', 'إيقاف التنشيط الصوتي')
  return <div className="voice" data-phase={phase} data-mic={opened ? 'loading' : mic} data-open={trouble || phase !== 'idle'}>
    {/* One button throughout, so keyboard focus survives a question. */}
    <button ref={mark} className={showing ? 'voice-mark' : 'status-camera voice-mark'} title={off} aria-label={off}
      aria-disabled={showing} onClick={showing ? undefined : turnOff}>
      {hearing(phase) ? <Wave engine={engine}/> : phase === 'answering' ? <Check size={17}/> : asking ? <i className="voice-ring"/>
        : mic === 'on' || mic === 'starting' ? <Mic size={16}/> : <MicOff size={16}/>}
    </button>
    <div className="voice-body">
      <p className="voice-text" aria-hidden="true" title={question || label}>
        {label && question && <small>{label}</small>}
        <span dir="auto">{question || label}</span>
      </p>
      {trouble && (mic === 'denied' || mic === 'no_mic' || mic === 'failed') &&
        <button className="voice-retry" onClick={() => { setMic('starting'); engine.current?.open(); mark.current?.focus() }}>{t('Try again', 'حاول مجددًا')}</button>}
      {active && <button className="status-camera" onClick={() => { cancel(); mark.current?.focus() }} title={t('Cancel (Escape)', 'إلغاء (Escape)')} aria-label={t('Cancel question', 'إلغاء السؤال')}><X size={15}/></button>}
    </div>
    {/* Live words are left out: announcing every partial guess would talk over the person. */}
    <span className="voice-sr" role="status">{hearing(phase) ? label : [label, question].filter(Boolean).join(' ')}</span>
  </div>
}

/** Bands of the voice range in Hz, loudest in the middle. */
const BANDS = [[2_400, 4_500], [600, 1_200], [90, 300], [300, 600], [1_200, 2_400]] as const

/** The microphone's live spectrum, written straight to the bars so React never re-renders for it. */
function Wave({ engine }: { engine: RefObject<Engine | null> }) {
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    // With reduced motion the bars brighten instead of moving.
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('[data-reduced="true"]') !== null
    let bins = new Uint8Array(0)
    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw)
      const analyser = engine.current?.analyser
      if (!analyser || !root.current) return
      if (bins.length !== analyser.frequencyBinCount) bins = new Uint8Array(analyser.frequencyBinCount)
      analyser.getByteFrequencyData(bins)
      const perHz = bins.length / (analyser.context.sampleRate / 2)
      for (const [i, [low, high]] of BANDS.entries()) {
        const level = Math.max(...bins.subarray(Math.floor(low * perHz), Math.ceil(high * perHz)), 0) / 255
        const style = (root.current.children[i] as HTMLElement).style
        style.transform = `scaleY(${still ? 0.6 : (0.18 + 0.82 * level ** 1.6).toFixed(3)})`
        if (still) style.opacity = String(0.35 + 0.65 * level)
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [engine])
  return <i className="voice-wave" ref={root}>{BANDS.map(([low]) => <b key={low}/>)}</i>
}
