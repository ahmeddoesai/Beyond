import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { Action, Artifact } from '@beyond/shared'
import { Bell, Camera as CameraOn, CameraOff, Hand, LayoutGrid, Settings2, X } from 'lucide-react'
import { useWindows, WindowLayer, type AppId } from './windows'
import { Notes, Timer, Calculator } from './apps'
import { useReminderClock } from './apps/reminders/clock'
import { chime } from './sound'
import { Brand, Fullscreen } from './Controls'
import { Settings, Help } from './Settings'
import { perform, type Shell } from './agent'
import { flyTo } from './ai/cursor'
import { describeAction } from './ai/describe'
import type { SpokenQuestion, WorkspaceContext } from './ai/types'
import { addEvent } from './apps/calendar/store'
import { addReminder } from './apps/reminders/store'
import { loadLayout } from './windows/storage'
import { scenes, type Preferences, type UpdatePreferences, type Lang } from './preferences'
import { useCamera, type CameraState } from './camera'
import { HandsLayer, useHandsSummary } from './gestures/HandsLayer'
import { handsStore } from './gestures/store'
import { ArtifactWindow } from './viewer'
import { saveToStudio } from './studio/save'
import type { Quality } from './gestures/engine'
import type { Swipe } from './gestures/hand'
import { registry } from './registry'
import './workspace.css'

import type { Project } from './studio/content'
const Studio = lazy(() => import('./studio/Studio'))
const Calendar = lazy(() => import('./apps/calendar').then(m => ({ default: m.Calendar })))
const Reminders = lazy(() => import('./apps/reminders').then(m => ({ default: m.Reminders })))
const Whiteboard = lazy(() => import('./apps/whiteboard').then(m => ({ default: m.Whiteboard })))
const Community = lazy(() => import('./apps/community').then(m => ({ default: m.Community })))
const Plans = lazy(() => import('./apps/plans').then(m => ({ default: m.Plans })))
const Lens = lazy(() => import('./lens').then(m => ({ default: m.Lens })))
const Arcade = lazy(() => import('./apps/arcade').then(m => ({ default: m.Arcade })))
const BeyondAI = lazy(() => import('./ai/BeyondAI'))
const Silent = lazy(() => import('./silent/Silent'))
const HandsFree = lazy(() => import('./ai/handsfree/HandsFree'))

type WorkspaceProps = { cameraOnly: boolean; prefs: Preferences; update: UpdatePreferences; quality: Quality }

export default function Workspace(props: WorkspaceProps) {
  const [layout, setLayout] = useState<Awaited<ReturnType<typeof loadLayout>>>()
  useEffect(() => {
    let current = true
    void loadLayout().then(value => { if (current) setLayout(value) })
    return () => { current = false }
  }, [])
  // Start with both overlays without replacing the standard workspace's hand preferences.
  const [hands, setHands] = useState({ twoHands: true, skeleton: true, reach: Math.min(props.prefs.reach, .84) })
  if (!layout) return null
  if (!props.cameraOnly) return <Desktop {...props} layout={layout}/>
  const update: UpdatePreferences = ({ twoHands, skeleton, reach, ...rest }) => {
    setHands(current => ({
      twoHands: twoHands ?? current.twoHands, skeleton: skeleton ?? current.skeleton, reach: reach ?? current.reach,
    }))
    if (Object.keys(rest).length) props.update(rest)
  }
  return <Desktop {...props} prefs={{ ...props.prefs, ...hands, voice: false, immersion: 0 }} update={update} layout={layout}/>
}

function Clock({ lang, big }: { lang: Lang; big?: boolean }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 5000)
    return () => clearInterval(id)
  }, [])
  const time = now.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  if (!big) return <time dir="ltr">{time}</time>
  return <div className="desk-clock" aria-hidden="true">
    <time dir="ltr">{time}</time>
    <span>{now.toLocaleDateString(lang, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
  </div>
}

function Orb({ id, size }: { id: AppId; size?: number }) {
  const { icon: Icon, from, to } = registry[id]
  return <span className="app-orb" style={{ '--from': from, '--to': to } as CSSProperties}><Icon size={size ?? 22}/></span>
}

function cameraCopy(state: CameraState, wanted: boolean, ar: boolean) {
  if (!wanted) return ar ? 'تشغيل الكاميرا واليدين' : 'Turn on camera and hands'
  if (state === 'live') return ar ? 'إيقاف الكاميرا واليدين' : 'Turn off camera and hands'
  if (state === 'denied') return ar ? 'الكاميرا محظورة' : 'Camera blocked'
  if (state === 'unavailable') return ar ? 'الكاميرا غير متاحة' : 'Camera unavailable'
  return ar ? 'جارٍ تشغيل الكاميرا…' : 'Starting camera…'
}

function HandsChip({ lang, live }: { lang: Lang; live: boolean }) {
  const { status, sides } = useHandsSummary()
  const ar = lang === 'ar'
  const label = !live ? (ar ? 'اليدان متوقفتان' : 'Hands off')
    : status === 'loading' ? (ar ? 'جارٍ تجهيز تتبع اليدين…' : 'Starting hand tracking…')
    : status === 'paused' ? (ar ? 'متوقف مؤقتًا: انقر على الصفحة' : 'Paused: click the page')
    : status === 'error' ? (ar ? 'تتبع اليدين غير متاح' : 'Hand tracking unavailable')
    : sides.length ? (ar ? `يدان في الصورة: ${sides.length}` : `${sides.length === 2 ? 'Both hands' : 'One hand'} tracked`)
    : (ar ? 'ارفع يدك أمام الكاميرا' : 'Raise a hand to the camera')
  return <span className="hands-chip" role="status" aria-label={label} title={label} data-status={live ? status : 'off'}>
    <Hand size={16}/>
    <i data-on={sides.includes('left')} aria-hidden="true"/>
    <i data-on={sides.includes('right')} aria-hidden="true"/>
  </span>
}

function Coach({ lang, close }: { lang: Lang; close: () => void }) {
  const ar = lang === 'ar'
  const tips = ar
    ? ['اضمم الإبهام والسبابة للنقر', 'اضمم الشريط أسفل النافذة لتحريكها', 'اضمم النافذة بيديك وباعد بينهما لتكبيرها', 'مرّر يدك المفتوحة للأعلى لفتح الشاشة الرئيسية', 'اختر الأوامر الصامتة لتدريب «افتح الملاحظات»']
    : ['Pinch thumb and index to click', 'Pinch the bar under a window to move it', 'Pinch a window with both hands and pull apart to resize', 'Swipe an open hand up for Home', 'Choose Silent commands to teach “Open Notes”']
  return <aside className="coach panel" aria-label={ar ? 'إرشادات اليدين' : 'Hand tips'}>
    <Hand size={20}/>
    <ol>{tips.map(tip => <li key={tip}>{tip}</li>)}</ol>
    <button className="round" aria-label={ar ? 'إخفاء' : 'Dismiss'} onClick={close}><X size={15}/></button>
  </aside>
}

/** Voice failing to load or crashing must never take the workspace down with it. */
class VoiceBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch() { this.props.onFail() }
  render() { return this.state.failed ? null : this.props.children }
}

/** Beyond AI is showing its error panel, so nobody else will end this question. */
function Unanswered({ question }: { question: SpokenQuestion }) {
  useEffect(() => question.done('failed'), [question])
  return null
}

function Desktop({ prefs, update, layout, quality, cameraOnly }: WorkspaceProps & { layout: Awaited<ReturnType<typeof loadLayout>> }) {
  const { lang } = prefs
  const ar = lang === 'ar'
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const camera = useCamera(video, prefs.camera)
  const live = camera.state === 'live'
  const [incoming, setIncoming] = useState<Project>()
  const [home, setHome] = useState(false)
  const [coach, setCoach] = useState(() => { try { return localStorage.getItem('beyond.coach.v1') !== 'done' } catch { return true } })
  const [quiet, setQuiet] = useState(false)
  const [alerts, setAlerts] = useState<{ id: string; title: string }[]>([])
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!notice) return
    const id = window.setTimeout(() => setNotice(''), 5000)
    return () => window.clearTimeout(id)
  }, [notice])
  useReminderClock(reminder => {
    setAlerts(list => [...list.filter(a => a.id !== reminder.id), reminder].slice(-3))
    if (prefs.sounds) chime()
  })
  useEffect(() => { setQuiet(false) }, [camera.state])
  const accent = prefs.accent || scenes[prefs.scene].color
  const manager = useWindows(layout, accent, true)
  const homeButton = useRef<HTMLButtonElement>(null)
  const homeGrid = useRef<HTMLDivElement>(null)
  const [artifact, setArtifact] = useState<Artifact | null>(null)
  const [game, setGame] = useState<string>()
  const titleFor = (id: AppId) => id === 'viewer' && artifact ? artifact.title : registry[id][lang]
  function iconFor(id: AppId) { const Icon = registry[id].icon; return <Icon size={20}/> }

  const apps = (Object.keys(registry) as AppId[]).filter(id => id !== 'viewer')
  const dockApps = prefs.pinned ? apps.filter(id => prefs.pinned!.includes(id)) : apps.filter(id => id !== 'help' && id !== 'plans')
  // Icons shrink to fit the edge the dock sits on, however many apps are pinned.
  const [viewport, setViewport] = useState(() => ({ w: innerWidth, h: innerHeight }))
  useEffect(() => {
    const resize = () => setViewport({ w: innerWidth, h: innerHeight })
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const vertical = (prefs.dock === 'left' || prefs.dock === 'right') && viewport.w > 700
  const room = vertical ? viewport.h - 160 : viewport.w - (viewport.w > 700 ? 220 : 40)
  const dockSize = Math.max(30, Math.min(prefs.dockSize, Math.floor(room / (dockApps.length + 1)) - 10))
  const open = (id: AppId) => { setHome(false); manager.open(id) }

  // Open-hand sweeps: up for Home, down to close it or tuck the front window away, sideways to flip windows.
  const swipe = useRef<(direction: Swipe) => void>(() => {})
  useEffect(() => {
    swipe.current = direction => {
      const visible = manager.windows.filter(w => !w.minimized)
      if (direction === 'up') setHome(true)
      else if (direction === 'down') { if (home) setHome(false); else if (manager.activeId) manager.minimize(manager.activeId) }
      else if (visible.length > 1) manager.focus(direction === 'right' ? visible[0].id : visible[visible.length - 2].id)
    }
  })
  useEffect(() => {
    const listener = (event: Event) => swipe.current((event as CustomEvent<{ direction: Swipe }>).detail.direction)
    window.addEventListener('beyond:swipe', listener)
    return () => window.removeEventListener('beyond:swipe', listener)
  }, [])

  useEffect(() => {
    if (!home) return
    const back = homeButton.current
    homeGrid.current?.querySelector('button')?.focus()
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setHome(false) }
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('keydown', escape); back?.focus() }
  }, [home])

  // Beyond AI drives the workspace: a glowing cursor flies to what it is about to use, then acts.
  const shell = useRef<Shell | null>(null)
  const openArtifact = useCallback((artifact: Artifact) => {
    setArtifact(artifact)
    manager.open('viewer')
  }, [manager])
  useEffect(() => {
    shell.current = {
      lang, manager, cameraOnly, update, openArtifact, addEvent, addReminder,
      startGame: (id: string) => { setGame(id); manager.open('arcade') },
      saveArtifact: saveToStudio,
      size: () => ({ w: manager.layerRef.current?.clientWidth || innerWidth, h: manager.layerRef.current?.clientHeight || innerHeight }),
    }
  })
  const act = useCallback(async (action: Action, artifacts: Artifact[]) => {
    const app = action.type === 'open_app' ? action.payload.appId
      : action.type === 'create_note' ? 'notes' : action.type === 'set_timer' ? 'timer'
      : action.type === 'add_reminder' ? 'reminders' : action.type === 'add_event' ? 'calendar'
      : action.type === 'start_game' ? 'arcade' : null
    const win = action.type === 'close_window' || action.type === 'move_window' ? action.payload.windowId : null
    const target = (app && document.querySelector(`.dock [data-icon="${CSS.escape(app)}"]`))
      || (win && document.querySelector(`[data-window-id="${CSS.escape(win)}"]`))
      || (action.type === 'set_dock' && document.querySelector('.dock'))
      || document.querySelector('.desk-area')
    if (target) await flyTo(target, describeAction(action, lang, artifacts))
    return shell.current ? perform(action, artifacts, shell.current) : { ok: false, message: 'Not ready' }
  }, [lang])
  const context = useCallback((): WorkspaceContext => ({
    openApps: manager.windows.filter(w => !w.minimized).map(w => w.id),
    ...(manager.activeId ? { focusedAppId: manager.activeId } : {}),
    windows: manager.windows.map(w => ({ id: w.id, appId: w.id })),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }), [manager])

  // Hands-free: a spoken question opens Beyond AI and asks itself there.
  const [spoken, setSpoken] = useState<SpokenQuestion | null>(null)
  const [hold, setHold] = useState(false)
  const ask = (text: string, signal: AbortSignal) => new Promise<Parameters<SpokenQuestion['done']>[0]>(resolve => {
    const question: SpokenQuestion = { text, signal, done: outcome => { setSpoken(current => current === question ? null : current); resolve(outcome) } }
    signal.addEventListener('abort', () => question.done('stopped'))
    setSpoken(question)
    open('assistant')
  })
  // The window was closed before it could ask or answer.
  const abandoned = spoken && !manager.windows.some(w => w.id === 'assistant') ? spoken : null
  useEffect(() => abandoned?.done('stopped'), [abandoned])

  function renderApp(id: AppId) {
    switch (id) {
      case 'notes': return <Notes lang={lang}/>
      case 'calculator': return <Calculator lang={lang}/>
      case 'timer': return <Timer lang={lang}/>
      case 'calendar': return <Suspense fallback={null}><Calendar lang={lang}/></Suspense>
      case 'reminders': return <Suspense fallback={null}><Reminders lang={lang}/></Suspense>
      case 'whiteboard': return <Suspense fallback={null}><Whiteboard lang={lang} hands={handsStore}/></Suspense>
      case 'community': return <Suspense fallback={null}><Community lang={lang} openArtifact={openArtifact}/></Suspense>
      case 'plans': return <Suspense fallback={null}><Plans lang={lang}/></Suspense>
      case 'arcade': return <Suspense fallback={null}><Arcade lang={lang} initialGame={game}/></Suspense>
      case 'viewer': return <ArtifactWindow artifact={artifact} lang={lang}/>
      case 'lens': return <Suspense fallback={null}><Lens lang={lang} video={live ? video : null}/></Suspense>
      case 'settings': return <Settings cameraOnly={cameraOnly} prefs={prefs} update={update} quality={quality}/>
      case 'help': return <Help cameraOnly={cameraOnly} lang={lang} word={prefs.wakeWord}/>
      case 'studio': return <Suspense fallback={null}>
        <Studio lang={lang} incoming={incoming} consumed={() => setIncoming(undefined)}/>
      </Suspense>
      case 'assistant': return <Suspense fallback={null}>
        <BeyondAI cameraOnly={cameraOnly} active={manager.activeId === id && !home} lang={lang} video={live ? video : null} act={act} openArtifact={openArtifact} context={context}
          spoken={spoken} onHold={setHold}/>
      </Suspense>
    }
  }

  const cameraLabel = cameraCopy(camera.state, prefs.camera, ar)
  const homeLabel = ar ? 'الشاشة الرئيسية' : 'Home'
  return <main className="workspace" data-dock={prefs.dock} data-passthrough={live} style={{ '--dock-size': dockSize + 'px' } as CSSProperties}>
    <video ref={setVideo} className="passthrough" hidden={!live} playsInline muted aria-hidden="true"/>
    <header className="status-bar">
      <a href="#" className="status-brand" title={ar ? 'الصفحة الرئيسية' : 'Back to start'} aria-label={ar ? 'الصفحة الرئيسية' : 'Back to start'}><Brand/></a>
      <div className="status-capsule panel">
        <Clock lang={lang}/>
        <i className="status-sep" aria-hidden="true"/>
        <HandsChip lang={lang} live={live}/>
        <button className={'status-camera ' + camera.state} aria-label={cameraLabel} title={cameraLabel} aria-pressed={prefs.camera && live}
          onClick={() => update({ camera: !prefs.camera })}>
          {prefs.camera && live ? <CameraOn size={16}/> : <CameraOff size={16}/>}
        </button>
        {prefs.voice && <VoiceBoundary key={`${lang} ${prefs.wakeWord}`} onFail={() => setNotice(ar ? 'تعذّر تشغيل الصوت. أعد تحميل الصفحة للمحاولة مجددًا.' : 'Voice couldn’t start. Reload the page to try again.')}>
          <Suspense fallback={null}><HandsFree lang={lang} word={prefs.wakeWord} hold={hold} ask={ask} turnOff={() => {
            update({ voice: false })
            setNotice(ar ? 'توقف التنشيط الصوتي. يمكنك تشغيله من الإعدادات ← بيوند الذكي.' : 'Voice Activation is off. Turn it back on in Settings → Beyond AI.')
          }}/></Suspense>
        </VoiceBoundary>}
      </div>
      <div className="status-actions">
        {live && video && <Suspense fallback={null}><Silent lang={lang} video={video} open={open}/></Suspense>}
        <button className="round" aria-label={titleFor('settings')} title={titleFor('settings')} onClick={() => manager.toggle('settings')}><Settings2 size={18}/></button>
        <Fullscreen lang={lang}/>
      </div>
    </header>

    {prefs.showDock && <nav aria-label={ar ? 'شريط التطبيقات' : 'Dock'} className="dock panel">
      <button ref={homeButton} className="dock-icon dock-home" aria-label={homeLabel} aria-expanded={home} onClick={() => setHome(!home)}>
        <LayoutGrid size={22}/><span className="hint">{homeLabel}</span>
      </button>
      <i aria-hidden="true"/>
      {dockApps.map(id =>
        <button key={id} className="dock-icon" aria-label={titleFor(id)} data-icon={id}
          data-running={manager.windows.some(w => w.id === id)} aria-pressed={manager.activeId === id}
          onClick={() => { setHome(false); manager.toggle(id) }}>
          <Orb id={id}/><span className="hint">{titleFor(id)}</span>
        </button>)}
    </nav>}

    <div className="desk-area">
      {prefs.clock && !live && !manager.activeId && !home && <Clock lang={lang} big/>}
      <WindowLayer manager={manager} titleFor={titleFor} iconFor={iconFor} renderApp={renderApp} lang={lang}
        renderFailed={id => id === 'assistant' && spoken && <Unanswered question={spoken}/>} curve={quality === 'high' ? prefs.curve : 0}/>
    </div>

    {home && <div className="home" role="dialog" aria-modal="true" aria-label={homeLabel} onPointerDown={e => { if (e.target === e.currentTarget) setHome(false) }}>
      <div className="home-grid" ref={homeGrid}>
        {apps.map((id, i) => <button key={id} className="home-app" style={{ '--i': i } as CSSProperties} onClick={() => open(id)}>
          <Orb id={id} size={34}/><span>{titleFor(id)}</span>
        </button>)}
      </div>
    </div>}

    {live && video && <HandsLayer video={video} skeleton={prefs.skeleton} settings={{
      sensitivity: prefs.sensitivity, smoothing: prefs.smoothing, twoHands: prefs.twoHands,
      reach: prefs.reach, swipe: prefs.swipe, quality,
    }}/>}
    {live && coach && !manager.activeId && !home && <Coach lang={lang} close={() => { setCoach(false); try { localStorage.setItem('beyond.coach.v1', 'done') } catch { /* fine */ } }}/>}
    {prefs.camera && !quiet && (camera.state === 'denied' || camera.state === 'unavailable') && <div className="toast camera-problem" role="status">
      {camera.state === 'denied'
        ? (ar ? 'اسمح بالكاميرا من شريط العنوان لاستخدام يديك. يمكنك المتابعة بالفأرة.' : 'Allow the camera in the address bar to use your hands. Mouse and keyboard still work.')
        : (ar ? 'لا توجد كاميرا متاحة. يمكنك المتابعة بالفأرة ولوحة المفاتيح.' : 'No camera available. Mouse and keyboard still work.')}
      <button className="plain" onClick={() => void camera.retry()}>{ar ? 'إعادة المحاولة' : 'Try again'}</button>
      <button className="round" aria-label={ar ? 'إخفاء' : 'Dismiss'} onClick={() => setQuiet(true)}><X size={14}/></button>
    </div>}
    {alerts.length > 0 && <div className="alerts" role="alert">
      {alerts.map(alert => <div key={alert.id} className="alert panel">
        <span className="app-orb-mini"><Bell size={16}/></span>
        <div><small>{ar ? 'تذكير' : 'Reminder'}</small><b>{alert.title}</b></div>
        <button className="plain" onClick={() => { setAlerts(list => list.filter(a => a.id !== alert.id)); open('reminders') }}>{ar ? 'فتح' : 'Open'}</button>
        <button className="round" aria-label={ar ? 'إخفاء' : 'Dismiss'} onClick={() => setAlerts(list => list.filter(a => a.id !== alert.id))}><X size={14}/></button>
      </div>)}
    </div>}
    {notice && <div className="toast" role="status">{notice}</div>}
    {manager.storageUnavailable && <div className="toast" role="alert">{ar ? 'تعذّر حفظ ترتيب النوافذ' : 'Layout could not be saved.'}</div>}
  </main>
}
