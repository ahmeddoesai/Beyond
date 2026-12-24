import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Action, Artifact, ArtifactKind, UsageResponse } from '@beyond/shared'
import {
  AppWindow, ArrowUp, BellPlus, Box, Brain, CalendarPlus, Camera, Check, ChevronLeft, ChevronRight, CircleSlash, Eye, Gamepad2,
  LayoutGrid, LoaderCircle, Mic, Mountain, Move, NotebookPen, Orbit, Palette, PanelLeft, RotateCcw, Rocket, Save, ScanEye, Sparkles,
  Square, Timer, Volume2, VolumeX, Wand2, Workflow, X, Zap, ChartColumn, SlidersHorizontal, Hand, type LucideIcon,
} from 'lucide-react'
import { AiError, chat, create, errorMessage, newRequestId, usage as fetchUsage, vision } from './api'
import { loadHistory, runSteps, saveHistory, toChatMessages, type Message, type Step } from './agent'
import { describeAction } from './describe'
import { flyTo } from './cursor'
import { speak, stopSpeaking, usePushToTalk } from './voice'
import type { ActResult, BeyondAIProps, SpokenQuestion } from './types'
import './ai.css'

type Mode = 'auto' | 'fast' | 'think' | ArtifactKind
type Snapshot = { url: string; width: number; height: number; base64: string }

const ACTION_ICONS: Record<Action['type'], LucideIcon> = {
  open_app: AppWindow, close_window: X, move_window: Move, arrange_windows: LayoutGrid, set_theme: Palette, create_note: NotebookPen,
  add_reminder: BellPlus, add_event: CalendarPlus, set_timer: Timer, start_game: Gamepad2, set_environment: Mountain, set_dock: PanelLeft,
  show_artifact: Eye, save_artifact: Save,
}
const KINDS: Record<ArtifactKind, { icon: LucideIcon; en: string; ar: string }> = {
  diagram: { icon: Workflow, en: 'Diagram', ar: 'مخطط' },
  chart: { icon: ChartColumn, en: 'Chart', ar: 'رسم بياني' },
  scene: { icon: Box, en: '3D model', ar: 'نموذج ثلاثي الأبعاد' },
  simulation: { icon: Orbit, en: 'Simulation', ar: 'محاكاة' },
  mini_app: { icon: SlidersHorizontal, en: 'Mini-app', ar: 'تطبيق مصغّر' },
}
const isKind = (mode: Mode): mode is ArtifactKind => mode in KINDS
const SUGGESTIONS: { en: string; ar: string; icon: LucideIcon; kind?: ArtifactKind; camera?: true }[] = [
  { en: 'Plan my day and set reminders', ar: 'خطّط يومي وأضف التذكيرات', icon: CalendarPlus },
  { en: 'Explain photosynthesis as a diagram', ar: 'اشرح البناء الضوئي بمخطط', icon: Workflow, kind: 'diagram' },
  { en: 'Build a 3D rocket', ar: 'ابنِ صاروخًا ثلاثي الأبعاد', icon: Rocket, kind: 'scene' },
  { en: 'Simulate a pendulum', ar: 'حاكِ حركة البندول', icon: Orbit, kind: 'simulation' },
  { en: 'What am I holding?', ar: 'ماذا أحمل في يدي؟', icon: ScanEye, camera: true },
]
const SPEAK_KEY = 'beyond.ai.speak'
/** Marks the id of a question asked hands-free, so trying it again later stays hands-free too. */
const HANDS_FREE = 'voice-'
const motion = (): ScrollBehavior => matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('[data-reduced="true"]') ? 'auto' : 'smooth'

/** One mirrored frame of the passthrough view, as the user sees it, at most 1024 px on its long side. */
function captureFrame(video: HTMLVideoElement): Snapshot | null {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null
  const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight))
  const width = Math.max(16, Math.round(video.videoWidth * scale)), height = Math.max(16, Math.round(video.videoHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')
  if (!g) return null
  g.translate(width, 0)
  g.scale(-1, 1)
  g.drawImage(video, 0, 0, width, height)
  const url = canvas.toDataURL('image/jpeg', 0.8)
  return { url, width, height, base64: url.slice(url.indexOf(',') + 1) }
}

/** Replies are plain text; only **bold** is honoured. Never HTML. */
function Rich({ text }: { text: string }) {
  return <>{text.split(/\*\*(.+?)\*\*/g).map((part, i) => i % 2 ? <strong key={i}>{part}</strong> : part)}</>
}

export function BeyondAI({ cameraOnly, active, lang, video, act, openArtifact, context, spoken, onHold }: BeyondAIProps) {
  const ar = lang === 'ar'
  const t = useCallback((en: string, arabic: string) => ar ? arabic : en, [ar])
  const [messages, setMessages] = useState<Message[]>(() => loadHistory())
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<Mode>('auto')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [notice, setNotice] = useState('')
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [credits, setCredits] = useState<UsageResponse | null>(null)
  const [speaking, setSpeaking] = useState(() => { try { return localStorage.getItem(SPEAK_KEY) === 'on' } catch { return false } })
  const turn = useRef<AbortController | null>(null)
  const approval = useRef<((ok: boolean) => void) | null>(null)
  const pictures = useRef(new Map<string, string>())
  const history = useRef(messages)
  history.current = messages
  const log = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const live = useRef({ lang, act, openArtifact, context, speaking, credits })
  live.current = { lang, act, openArtifact, context, speaking, credits }

  const refreshCredits = useCallback(async () => {
    try { setCredits(await fetchUsage()) } catch { /* the pill just stays as it was */ }
  }, [])
  useEffect(() => { void refreshCredits() }, [refreshCredits])
  useEffect(() => saveHistory(messages), [messages])
  useEffect(() => {
    if (busy || !status) return
    const id = setTimeout(() => setStatus(''), 6_000)
    return () => clearTimeout(id)
  }, [busy, status])
  useEffect(() => () => { turn.current?.abort(); stopSpeaking() }, [])
  // Bring each new message's top into view; StepRow keeps the live step visible while it runs.
  useEffect(() => {
    const el = log.current
    const last = el?.querySelectorAll<HTMLElement>(':scope > [data-id]')
    const target = last?.[last.length - 1]
    if (el && target) el.scrollBy({ top: target.getBoundingClientRect().top - el.getBoundingClientRect().top - 8, behavior: motion() })
  }, [messages.length])

  const patch = (id: string, change: Partial<Message>) => setMessages(list => list.map(m => m.id === id ? { ...m, ...change } : m))

  function stop(announce = true) {
    turn.current?.abort()
    turn.current = null
    stopSpeaking()
    setBusy(false)
    if (announce) setStatus(t('Stopped. Nothing else will run.', 'تم الإيقاف. لن يُنفَّذ أي شيء آخر.'))
  }

  async function perform(action: Action, artifacts: Artifact[]): Promise<ActResult> {
    const { lang, act, openArtifact } = live.current
    const label = describeAction(action, lang, artifacts)
    setStatus(`${label}…`)
    if (action.type === 'show_artifact') {
      const artifact = artifacts.find(a => a.id === action.payload.artifactId)
      if (!artifact) return { ok: false, message: t('That result wasn’t in the reply.', 'هذه النتيجة غير موجودة في الرد.') }
      const card = root.current?.querySelector(`[data-artifact="${artifact.id}"]`)
      if (card) await flyTo(card, label)
      openArtifact(artifact)
      return { ok: true, message: t('Opened', 'تم الفتح') }
    }
    return act(action, artifacts)
  }

  function approve(_: number, signal: AbortSignal): Promise<boolean> {
    return new Promise(resolve => {
      if (signal.aborted) return resolve(false)
      const done = (ok: boolean) => { approval.current = null; signal.removeEventListener('abort', cancel); resolve(ok) }
      const cancel = () => done(false)
      approval.current = done
      signal.addEventListener('abort', cancel)
      setStatus(t('Waiting for your OK to continue.', 'بانتظار موافقتك للمتابعة.'))
    })
  }

  async function submit(text: string, options: { kind?: ArtifactKind; image?: Snapshot | null; base?: Message[]; spoken?: SpokenQuestion; handsFree?: boolean } = {}) {
    const { spoken, handsFree = spoken !== undefined } = options
    const image = handsFree ? null : options.image === undefined ? snapshot : options.image
    const question = text.trim() || (image ? t('What is this?', 'ما هذا؟') : '')
    if (!question) return
    stop(false)
    const controller = new AbortController()
    turn.current = controller
    const { signal } = controller
    const cancel = () => { if (turn.current === controller) stop() }
    spoken?.signal.addEventListener('abort', cancel)
    // Hands-free, focus can be anywhere: Escape stops the answer and its steps until the last one is done.
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    if (handsFree) window.addEventListener('keydown', escape, true)
    const asked: Message = { id: (handsFree ? HANDS_FREE : '') + newRequestId(), role: 'user', text: question, ...(image ? { image: true } : {}) }
    if (image) pictures.current.set(asked.id, image.url)
    const before = options.base ?? history.current
    setMessages([...before, asked])
    // A spoken question leaves whatever is being typed or attached alone.
    if (!handsFree) { setDraft(''); setSnapshot(null) }
    setNotice('')
    setBusy(true)
    setStatus(t('Thinking…', 'أفكّر…'))
    const { lang, context, speaking } = live.current
    const kind = options.kind ?? (!handsFree && isKind(mode) ? mode : undefined)
    try {
      let shared
      try { shared = context() } catch { shared = undefined }
      const reply = image
        ? await vision(lang, {
          mode: mode === 'think' ? 'think' : kind ? 'create' : 'vision', question,
          image: { mimeType: 'image/jpeg', width: image.width, height: image.height, dataBase64: image.base64 }, ...(shared ? { context: shared } : {}),
        }, signal)
        : kind
          ? await create(lang, { kind, description: question, context: toChatMessages(before).slice(-4).map(m => `${m.role}: ${m.content}`).join('\n').slice(-4_000) }, signal)
          : await chat(lang, { mode: isKind(mode) ? 'auto' : mode, messages: toChatMessages([...before, asked]), ...(shared ? { context: shared } : {}) }, signal)
      if (signal.aborted) return
      const id = newRequestId()
      const artifacts = reply.artifacts ?? []
      setMessages(list => [...list, { id, role: 'assistant', text: reply.text, engine: reply.engine, artifacts }])
      spoken?.done('answered')
      if (speaking && !handsFree && reply.text) speak(reply.text, lang)
      const actions = [...reply.actions ?? []]
      // Hands-free: a creation opens by itself even when the model forgot to say so.
      if (handsFree && artifacts[0] && !actions.some(a => a.type === 'show_artifact')) {
        actions.push({ id: 'show', type: 'show_artifact', confirmationRequired: false, payload: { artifactId: artifacts[0].id } })
      }
      if (actions.length) {
        const steps = await runSteps(actions, { act: action => perform(action, artifacts), approve, onChange: steps => patch(id, { steps }), signal })
        if (!signal.aborted) {
          const done = steps.filter(s => s.status === 'done').length
          setStatus(t(`Done: ${done} of ${steps.length} steps completed.`, `تم: اكتملت ${done.toLocaleString('ar')} من ${steps.length.toLocaleString('ar')} خطوات.`))
        }
      } else setStatus(t('Reply ready.', 'الرد جاهز.'))
    } catch (error) {
      if (signal.aborted) return
      let resetsAt = live.current.credits?.resetsAt
      if (error instanceof AiError && error.code === 'quota_exceeded') {
        try { const fresh = await fetchUsage(); setCredits(fresh); resetsAt = fresh.resetsAt } catch { /* keep the last known time */ }
      }
      const message = errorMessage(error, live.current.lang, resetsAt)
      setMessages(list => [...list, { id: newRequestId(), role: 'assistant', text: message, error: true }])
      spoken?.done('failed')
      setStatus(message)
    } finally {
      window.removeEventListener('keydown', escape, true)
      spoken?.done('stopped')
      if (turn.current === controller) {
        turn.current = null
        setBusy(false)
      }
      void refreshCredits()
    }
  }

  const voice = usePushToTalk(active && !cameraOnly, lang, (text, send) => {
    if (send) void submit(text)
    else {
      setDraft(d => (d.trim() ? `${d.trim()} ${text}` : text))
      field.current?.focus()
    }
  }, setNotice)

  useEffect(() => {
    if (!spoken) return
    // Deferred so StrictMode's trial mount asks nothing: exactly one submission per question.
    const id = setTimeout(() => void submit(spoken.text, { spoken }))
    return () => clearTimeout(id)
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [spoken])
  const waiting = busy && messages.at(-1)?.role === 'user'
  const hold = waiting || voice.state !== 'idle'
  useEffect(() => {
    onHold(hold)
    return () => onHold(false)
  }, [hold, onHold])

  function snap(): Snapshot | null {
    const frame = video ? captureFrame(video) : null
    if (!frame) setNotice(t('Turn on the camera from the top bar first, then try again.', 'شغّل الكاميرا من الشريط العلوي أولًا، ثم حاول مجددًا.'))
    return frame
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (busy && !draft.trim() && !snapshot) stop()
    else void submit(draft)
  }

  function reset() {
    stop(false)
    setMessages([])
    pictures.current.clear()
    setStatus(t('New conversation.', 'محادثة جديدة.'))
  }

  function toggleSpeech() {
    const next = !speaking
    setSpeaking(next)
    if (!next) stopSpeaking()
    try { localStorage.setItem(SPEAK_KEY, next ? 'on' : 'off') } catch { /* not remembered, still works */ }
  }

  const listening = voice.state === 'recording' || voice.state === 'starting'
  const working = busy || voice.state !== 'idle'
  const barText = voice.state === 'starting' ? t('Starting the microphone…', 'جارٍ تشغيل الميكروفون…')
    : voice.state === 'recording' ? t(`Listening… ${voice.left}s left. Release or tap to finish.`, `أستمع… بقي ${voice.left.toLocaleString('ar')} ث. اترك الزر أو انقر للإنهاء.`)
      : voice.state === 'transcribing' ? t('Turning your voice into text…', 'أحوّل صوتك إلى نص…') : status
  const modeChip = (value: Mode, icon: ReactNode, label: string) =>
    <button type="button" className="bai-chip" aria-pressed={mode === value} onClick={() => { setMode(value); setCreating(false) }}>{icon}{label}</button>

  return (
    <div ref={root} className="bai" dir={ar ? 'rtl' : 'ltr'} lang={lang} tabIndex={-1} data-working={working}
      onKeyDown={e => {
        if (e.key === 'Escape' && working) { e.preventDefault(); if (voice.state !== 'idle') voice.cancel(); else stop() }
        else if (!cameraOnly) voice.keys.onKeyDown(e)
      }} onKeyUp={cameraOnly ? undefined : voice.keys.onKeyUp}>
      <header className="bai-head">
        <span className="bai-orb" data-busy={working} aria-hidden="true" />
        <h2>Beyond AI</h2>
        {credits && <span className="bai-credits" title={t(`Refreshes ${new Date(credits.resetsAt).toLocaleString('en')}`, `يتجدّد ${new Date(credits.resetsAt).toLocaleString('ar')}`)}>
          <Zap size={14} aria-hidden="true" />
          {credits.aiEnabled ? (credits.allowance >= Number.MAX_SAFE_INTEGER ? t('Unlimited', 'غير محدود') : t(`${credits.remaining} credits`, `الرصيد ${credits.remaining}`)) : t('AI paused', 'الذكاء الاصطناعي متوقف')}
        </span>}
        <button type="button" className="bai-icon" aria-pressed={speaking} onClick={toggleSpeech}
          aria-label={t('Read replies aloud', 'قراءة الردود بصوت عالٍ')} title={t('Read replies aloud', 'قراءة الردود بصوت عالٍ')}>
          {speaking ? <Volume2 size={19} /> : <VolumeX size={19} />}
        </button>
        <button type="button" className="bai-icon" onClick={reset} disabled={!messages.length && !busy}
          aria-label={t('New conversation', 'محادثة جديدة')} title={t('New conversation', 'محادثة جديدة')}><RotateCcw size={18} /></button>
      </header>

      <div ref={log} className="bai-log" role="log" tabIndex={0} aria-label={t('Conversation', 'المحادثة')}>
        {!messages.length && (
          <div className="bai-empty">
            <span className="bai-orb bai-orb-big" data-busy={working} aria-hidden="true" />
            <h3>{t('What should we do?', 'ماذا نفعل الآن؟')}</h3>
            <p>{t('Talk, type or show me something. I can run Beyond for you and build diagrams, 3D models, simulations and mini-apps.',
              'تحدّث أو اكتب أو أرِني شيئًا. أستطيع تشغيل Beyond نيابةً عنك وبناء مخططات ونماذج ثلاثية الأبعاد ومحاكاة وتطبيقات مصغّرة.')}</p>
            <div className="bai-suggestions">
              {SUGGESTIONS.map(s => <button key={s.en} type="button" className="bai-suggestion" onClick={() => {
                if (s.camera) { const frame = snap(); if (frame) void submit(t(s.en, s.ar), { image: frame }) }
                else void submit(t(s.en, s.ar), s.kind ? { kind: s.kind } : {})
              }}><s.icon size={17} aria-hidden="true" />{t(s.en, s.ar)}{s.camera && t(' (Send photo)', ' (إرسال صورة)')}</button>)}
            </div>
            <p className="bai-hint"><Hand size={15} aria-hidden="true" />{cameraOnly ? t('Camera only · Microphone off', 'الكاميرا فقط · الميكروفون متوقف') : t('Pinch to tap. Hold the mic (or Space) to talk.', 'اقرص للنقر. اضغط مطولًا على الميكروفون (أو المسافة) للتحدث.')}</p>
          </div>
        )}
        {messages.map(m => m.role === 'user'
          ? <div key={m.id} data-id={m.id} className="bai-msg bai-user">
            {m.image && (pictures.current.get(m.id)
              ? <img className="bai-shot" src={pictures.current.get(m.id)} alt={t('Camera snapshot', 'لقطة من الكاميرا')} />
              : <small className="bai-meta"><Camera size={13} aria-hidden="true" />{t('Camera snapshot', 'لقطة من الكاميرا')}</small>)}
            <p dir="auto">{m.text}</p>
          </div>
          : <div key={m.id} data-id={m.id} className="bai-msg bai-ai" data-error={m.error === true}>
            {m.text && <p dir="auto"><Rich text={m.text} /></p>}
            {m.steps && m.steps.length > 0 && <ol className="bai-steps" aria-live="off" aria-label={t('Steps', 'الخطوات')}>
              {m.steps.map((step, i) => <StepRow key={i} step={step} lang={lang} artifacts={m.artifacts ?? []}
                onDecide={ok => approval.current?.(ok)} />)}
            </ol>}
            {m.artifacts && m.artifacts.length > 0 && <div className="bai-artifacts">
              {m.artifacts.map(a => {
                const Kind = KINDS[a.kind].icon
                return <button key={a.id} type="button" className="bai-artifact" data-artifact={a.id} onClick={() => openArtifact(a)}>
                  <span className="bai-artifact-icon"><Kind size={20} aria-hidden="true" /></span>
                  <span className="bai-artifact-text"><strong dir="auto">{a.title}</strong><small>{t(KINDS[a.kind].en, KINDS[a.kind].ar)}</small></span>
                  <span className="bai-open">{t('Open', 'فتح')}{ar ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}</span>
                </button>
              })}
            </div>}
            {m.error && <button type="button" className="bai-chip bai-retry" disabled={busy} onClick={() => {
              const index = messages.findLastIndex(x => x.role === 'user')
              const last = messages[index]
              if (last) void submit(last.text, { base: messages.slice(0, index), image: null, handsFree: last.id.startsWith(HANDS_FREE) })
            }}><RotateCcw size={15} aria-hidden="true" />{t('Try again', 'حاول مجددًا')}</button>}
            {m.engine && <small className="bai-meta">{t(`Answered by ${m.engine}`, `أجاب: ${m.engine}`)}</small>}
          </div>)}
        {waiting && <div className="bai-msg bai-ai bai-typing" aria-hidden="true"><i /><i /><i /></div>}
      </div>

      <div className="bai-bar" data-active={working || Boolean(status)}>
        <span className="bai-bar-orb" aria-hidden="true" data-busy={working} />
        <span role="status" className="bai-bar-text">{barText}</span>
        {busy && <button type="button" className="bai-stop" onClick={() => stop()}><Square size={13} fill="currentColor" aria-hidden="true" />{t('Stop', 'إيقاف')}</button>}
      </div>
      {notice && <p className="bai-notice" role="alert">{notice}<button type="button" className="bai-icon" onClick={() => setNotice('')}
        aria-label={t('Dismiss', 'إغلاق')}><X size={16} /></button></p>}

      <div className="bai-modes" role="group" aria-label={t('Reply mode', 'نمط الرد')}>
        {creating
          ? <>
            <button type="button" className="bai-chip" onClick={() => setCreating(false)} aria-label={t('Back', 'رجوع')}>
              {ar ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}</button>
            {(Object.keys(KINDS) as ArtifactKind[]).map(kind => {
              const Icon = KINDS[kind].icon
              return <button key={kind} type="button" className="bai-chip" aria-pressed={mode === kind} onClick={() => { setMode(kind); setCreating(false) }}>
                <Icon size={15} aria-hidden="true" />{t(KINDS[kind].en, KINDS[kind].ar)}</button>
            })}
          </>
          : <>
            {modeChip('auto', <Sparkles size={15} aria-hidden="true" />, t('Auto', 'تلقائي'))}
            {modeChip('fast', <Zap size={15} aria-hidden="true" />, t('Fast', 'سريع'))}
            {modeChip('think', <Brain size={15} aria-hidden="true" />, t('Think', 'تفكير'))}
            <button type="button" className="bai-chip" aria-pressed={isKind(mode)} onClick={() => setCreating(true)}>
              <Wand2 size={15} aria-hidden="true" />{isKind(mode) ? `${t('Create', 'إنشاء')} · ${t(KINDS[mode].en, KINDS[mode].ar)}` : t('Create', 'إنشاء')}
              {ar ? <ChevronLeft size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
            </button>
          </>}
      </div>

      <form className="bai-compose" onSubmit={onSubmit}>
        <button type="button" className="bai-icon" onClick={() => { const frame = snap(); if (frame) setSnapshot(frame) }}
          aria-label={t('Show the camera view', 'أرِني ما تراه الكاميرا')} title={video ? t('Show the camera view', 'أرِني ما تراه الكاميرا') : t('Turn on the camera first', 'شغّل الكاميرا أولًا')}
          data-off={!video}><Camera size={20} /></button>
        {snapshot && <button type="button" className="bai-thumb" onClick={() => setSnapshot(null)}
          aria-label={t('Remove the camera snapshot', 'إزالة لقطة الكاميرا')} title={t('Remove the camera snapshot', 'إزالة لقطة الكاميرا')}>
          <img src={snapshot.url} alt="" /><X size={12} aria-hidden="true" />
        </button>}
        <textarea ref={field} rows={1} dir="auto" value={draft} maxLength={4_000}
          placeholder={listening ? t('Listening…', 'أستمع…') : snapshot ? t('Ask about this view…', 'اسأل عن هذا المشهد…') : t('Ask Beyond anything…', 'اسأل Beyond أي شيء…')}
          aria-label={t('Message Beyond AI', 'رسالة إلى Beyond AI')}
          onChange={e => { setDraft(e.target.value); setNotice('') }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit() }
          }} />
        {!cameraOnly && <button type="button" ref={voice.meter} className="bai-mic" data-state={voice.state} {...voice.button}
          aria-pressed={listening} disabled={voice.state === 'transcribing'}
          aria-label={listening ? t('Stop listening', 'إيقاف الاستماع') : t('Talk (hold to talk, tap to dictate)', 'تحدّث (اضغط مطولًا للتحدث، أو انقر للإملاء)')}
          title={listening ? t('Stop listening', 'إيقاف الاستماع') : t('Hold to talk', 'اضغط مطولًا للتحدث')}>
          <svg className="bai-ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="100" /></svg>
          {voice.state === 'transcribing' ? <LoaderCircle size={20} className="bai-spin" /> : <Mic size={20} />}
        </button>}
        {busy && !draft.trim() && !snapshot
          ? <button key="stop" type="submit" className="bai-send" data-stop="" aria-label={t('Stop', 'إيقاف')} title={t('Stop', 'إيقاف')}><Square size={15} fill="currentColor" /></button>
          : <button key="send" type="submit" className="bai-send" disabled={!draft.trim() && !snapshot}
            aria-label={busy ? t('Interrupt and send', 'قاطِع وأرسل') : t('Send', 'إرسال')} title={busy ? t('Interrupt and send', 'قاطِع وأرسل') : t('Send', 'إرسال')}><ArrowUp size={20} /></button>}
      </form>
    </div>
  )
}

const STATUS_TEXT: Record<Step['status'], [string, string]> = {
  queued: ['Up next', 'التالي'], waiting: ['Needs your OK', 'يحتاج موافقتك'], running: ['Working…', 'جارٍ التنفيذ…'],
  done: ['Done', 'تم'], failed: ['Didn’t work', 'لم ينجح'], skipped: ['Skipped', 'تم التخطي'], stopped: ['Stopped', 'متوقف'],
}

function StepRow({ step, lang, artifacts, onDecide }: { step: Step; lang: BeyondAIProps['lang']; artifacts: Artifact[]; onDecide: (ok: boolean) => void }) {
  const Icon = ACTION_ICONS[step.action.type]
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const [en, ar] = STATUS_TEXT[step.status]
  const row = useRef<HTMLLIElement>(null)
  const active = step.status === 'running' || step.status === 'waiting'
  useEffect(() => {
    const el = row.current, log = el?.closest('.bai-log')
    if (!active || !el || !log) return
    const box = el.getBoundingClientRect(), view = log.getBoundingClientRect()
    if (box.bottom > view.bottom) log.scrollBy({ top: box.bottom - view.bottom + 12, behavior: motion() })
    else if (box.top < view.top) log.scrollBy({ top: box.top - view.top - 12, behavior: motion() })
  }, [active, step.status])
  return <li ref={row} className="bai-step" data-status={step.status}>
    <span className="bai-step-icon"><Icon size={16} aria-hidden="true" /></span>
    <span className="bai-step-text">
      <span dir="auto">{describeAction(step.action, lang, artifacts)}</span>
      {step.message && step.status !== 'running' && <small dir="auto">{step.message}</small>}
    </span>
    <span className="bai-step-state" title={t(en, ar)}>
      {step.status === 'running' && <LoaderCircle size={18} className="bai-spin" aria-hidden="true" />}
      {step.status === 'done' && <Check size={18} aria-hidden="true" />}
      {step.status === 'failed' && <X size={18} aria-hidden="true" />}
      {(step.status === 'skipped' || step.status === 'stopped') && <CircleSlash size={16} aria-hidden="true" />}
      <span className="bai-sr">{t(en, ar)}</span>
    </span>
    {step.status === 'waiting' && <span className="bai-decide">
      <button type="button" className="bai-approve" onClick={() => onDecide(true)}><Check size={16} aria-hidden="true" />{t('Approve', 'موافقة')}</button>
      <button type="button" className="bai-skip" onClick={() => onDecide(false)}>{t('Skip', 'تخطٍّ')}</button>
    </span>}
  </li>
}

export default BeyondAI
