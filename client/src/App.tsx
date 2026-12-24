import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react'
import Landing from './Landing'
import { loadPreferences, prefKey, scenes, type Preferences } from './preferences'
import { useQuality } from './quality'

const Workspace = lazy(() => import('./Workspace'))

export default function App() {
  const [prefs, setPrefs] = useState(loadPreferences)
  const [route, setRoute] = useState(location.hash)
  const cameraOnly = route === '#camera'
  const launched = cameraOnly || route === '#workspace'
  const [storageFailed, setStorageFailed] = useState(false)
  const { lang, scene, solid, contrast, reduced } = prefs
  const quality = useQuality(prefs.perf, launched)
  const flat = solid || contrast || quality === 'low'
  function update(changes: Partial<Preferences>) {
    setPrefs(current => ({ ...current, ...changes }))
  }
  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    try { localStorage.setItem(prefKey, JSON.stringify(prefs)) }
    catch { setStorageFailed(true) }
  }, [prefs, lang])
  useEffect(() => {
    const navigate = () => setRoute(location.hash)
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  function start() {
    update({ camera: true })
    location.hash = 'camera'
  }
  // Every look setting is a CSS variable, so changes apply instantly everywhere.
  const look = {
    '--accent': prefs.accent || scenes[scene].color,
    '--tint': prefs.tint,
    '--blur-set': `${flat ? 0 : quality === 'medium' ? Math.min(prefs.blur, 14) : prefs.blur}px`,
    '--radius': `${prefs.radius}px`,
    '--immersion': prefs.immersion,
    '--text-size': prefs.textSize,
  } as CSSProperties
  return <div className="beyond" style={look} data-quality={quality}
    data-reduced={reduced} data-solid={solid || contrast} data-contrast={contrast} data-workspace={launched}>
    {!cameraOnly && <div className="scenery" aria-hidden="true">
      {scenes.map(({ id }, i) => <img key={id} className={i === scene ? 'visible' : ''} src={'/scenes/'+id+'.webp'} alt="" fetchPriority={i === scene ? 'high' : 'low'}/>)}
    </div>}
    {launched
      ? <Suspense fallback={<div className="toast" role="status">{lang === 'ar' ? 'جارٍ الفتح…' : 'Opening workspace…'}</div>}><Workspace key={route} cameraOnly={cameraOnly} prefs={prefs} update={update} quality={quality}/></Suspense>
      : <Landing prefs={prefs} update={update} launch={start}/>}
    {storageFailed && <div className="toast" role="alert">{lang === 'ar' ? 'تعذر حفظ الإعدادات' : 'Preferences could not be saved.'}</div>}
  </div>
}
