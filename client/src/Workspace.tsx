import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Calculator as Calculate, CircleHelp, Shapes, LayoutGrid, NotebookPen, Settings2, Sparkles, Timer as Stopwatch, type LucideIcon } from 'lucide-react'
import { useWindows, WindowLayer, type AppId } from './windows'
import { Notes, Timer, Calculator } from './apps'
import { Brand, Fullscreen } from './Controls'
import { Settings, Help } from './Settings'
import { Camera } from './Camera'
import { canUseAssistant } from './assistant/availability'
import { loadLayout } from './windows/storage'
import { accents, type Preferences, type UpdatePreferences, type Lang } from './preferences'
import './workspace.css'

import type { Project } from './studio/content'
const Studio = lazy(() => import('./studio/Studio'))
const Assistant = lazy(() => import('./assistant/Assistant'))
const apps: Record<AppId, { icon: LucideIcon; en: string; ar: string }> = {
  notes: { icon: NotebookPen, en:'Notes', ar:'ملاحظات' },
  calculator: { icon:Calculate, en:'Calculator', ar:'الحاسبة' },
  timer: { icon:Stopwatch, en:'Timer', ar:'المؤقّت' },
  studio: { icon:Shapes, en:'Studio', ar:'الاستوديو' },
  assistant: { icon:Sparkles, en:'Assistant', ar:'المساعد' },
  settings: { icon:Settings2, en:'Settings', ar:'الإعدادات' },
  help: { icon:CircleHelp, en:'Help', ar:'المساعدة' },
}
function Time({ lang }: { lang: Lang }) {
  const [current, setCurrent] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setCurrent(new Date()), 5000)
    return () => clearInterval(id)
  }, [])
  return <div className="desk-time">
    <time dir="ltr">{current.toLocaleTimeString(lang, { hour:'2-digit', minute:'2-digit', hourCycle:'h23' })}</time>
    <span>{current.toLocaleDateString(lang, { weekday:'long', month:'long', day:'numeric' })}</span>
  </div>
}

type WorkspaceProps = { startRequested:boolean; prefs: Preferences; update: UpdatePreferences }

export default function Workspace(props: WorkspaceProps) {
  const [layout, setLayout] = useState<Awaited<ReturnType<typeof loadLayout>>>()
  useEffect(() => {
    let current = true
    void loadLayout().then(value => { if (current) setLayout(value) })
    return () => { current = false }
  }, [])
  return layout && <Desktop {...props} layout={layout}/>
}

function Desktop({ prefs, update, layout, startRequested }: WorkspaceProps & { layout: Awaited<ReturnType<typeof loadLayout>> }) {
  const { lang } = prefs
  const ar = lang === 'ar'
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const [incoming, setIncoming] = useState<Project>()
  const [launcher, setLauncher] = useState(false)
  const [hasAI, setHasAI] = useState(false)
  const manager = useWindows(layout, accents[prefs.accent].color, hasAI)
  const launcherButton = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLDivElement>(null)
  const titleFor = (id: AppId) => apps[id][lang]
  function iconFor(id: AppId) { const Icon = apps[id].icon; return <Icon size={22}/> }
  useEffect(() => { void canUseAssistant().then(setHasAI) }, [])
  useEffect(() => {
    if (!launcher) return
    const dismiss = (e: Event) => {
      if (!drawer.current?.contains(e.target as Node) && !launcherButton.current?.contains(e.target as Node)) setLauncher(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setLauncher(false); launcherButton.current?.focus() }
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', escape)
    document.addEventListener('focusin', dismiss)
    drawer.current?.querySelector('button')?.focus()
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', escape)
      document.removeEventListener('focusin', dismiss)
    }
  }, [launcher])
  const available = (Object.keys(apps) as AppId[]).filter(id => id !== 'assistant' || hasAI || manager.windows.some(w => w.id === 'assistant'))
  function renderApp(id: AppId) {
    switch (id) {
      case 'notes': return <Notes lang={lang}/>
      case 'calculator': return <Calculator lang={lang}/>
      case 'timer': return <Timer lang={lang}/>
      case 'settings': return <Settings prefs={prefs} update={update} hasAI={hasAI}/>
      case 'help': return <Help lang={lang}/>
      case 'studio': return <Suspense fallback={null}>
        <Studio lang={lang} incoming={incoming} consumed={() => setIncoming(undefined)}/>
      </Suspense>
      case 'assistant': return !hasAI ? <p className="prefs">{ar ? 'المساعد غير متاح على هذا الجهاز.' : 'On-device assistant unavailable.'}</p> : <Suspense fallback={null}><Assistant lang={lang} video={video} review={project => {
          setIncoming(project)
          manager.open('studio')
        }}/></Suspense>
    }
  }
  const openLabel = ar ? 'كل التطبيقات' : 'All apps'
  return <main className="workspace">
    <header className="desk-header split">
      <a href="#" title={ar ? 'الصفحة الرئيسية' : 'Back to home'} aria-label={ar ? 'الصفحة الرئيسية' : 'Back to home'}><Brand/></a>
      <div className="desk-controls">
        <Camera lang={lang} onVideo={setVideo} startRequested={startRequested}
          open={id => {setLauncher(false); manager.open(id)}}/>
        <button className="round" aria-label={titleFor('help')} title={titleFor('help')} onClick={() => manager.toggle('help')} data-gesture=""><CircleHelp size={19}/></button>
        <Fullscreen lang={lang}/>
      </div>
    </header>
    <div className="desk-area">
      {!video && !manager.activeId && !launcher && <Time lang={lang}/>}
      <WindowLayer manager={manager} titleFor={titleFor} iconFor={iconFor} renderApp={renderApp} lang={lang}/>
    </div>
    {manager.storageUnavailable && <div className="toast" role="alert">{ar ? 'تعذّر حفظ ترتيب النوافذ' : 'Layout could not be saved.'}</div>}
    <nav aria-label={ar ? 'شريط التطبيقات' : 'Dock'} className="dock panel">
      <button ref={launcherButton} className="dock-icon" aria-label={openLabel} aria-expanded={launcher} onClick={() => setLauncher(!launcher)} data-gesture="">
        <LayoutGrid size={23}/><span className="hint">{openLabel}</span>
      </button>
      <i aria-hidden="true"/>
      {available.filter(id => id !== 'help' || manager.windows.some(w => w.id === id)).map(id =>
        <button key={id} className="dock-icon" aria-label={titleFor(id)} data-icon={id} data-gesture=""
          data-running={manager.windows.some(w => w.id === id)} aria-pressed={manager.activeId === id}
          onClick={() => { setLauncher(false); manager.toggle(id) }}>
          {iconFor(id)}<span className="hint">{titleFor(id)}</span>
        </button>)}
    </nav>
    {launcher && <div className="drawer panel" ref={drawer} role="group" aria-label={openLabel}>
      <h2>{openLabel}</h2><div>{available.map(id => <button key={id} data-gesture="" onClick={() => { manager.open(id); setLauncher(false) }}>
        <span className="dock-icon" data-icon={id}>{iconFor(id)}</span>{titleFor(id)}
      </button>)}</div>
    </div>}
  </main>
}
