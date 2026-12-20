import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react'
import Landing from './Landing'
import { loadPreferences, prefKey, accents, type Preferences } from './preferences'

const Workspace = lazy(() => import('./Workspace'))

export default function App() {
  const [prefs, setPrefs] = useState(loadPreferences)
  const [launched, setLaunched] = useState(location.hash === '#workspace')
  const [startRequested, setStartRequested] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  const { lang, accent, solid, contrast, reduced } = prefs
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
    const navigate = () => {
      if (location.hash !== '#workspace') setStartRequested(false)
      setLaunched(location.hash === '#workspace')
    }
    window.addEventListener('hashchange', navigate)
    return () => window.removeEventListener('hashchange', navigate)
  }, [])
  const start = () => {
    setStartRequested(true)
    location.hash = 'workspace'
  }
  return <div className="beyond" style={{ '--accent': accents[accent].color } as CSSProperties}
    data-reduced={reduced} data-solid={solid || contrast} data-contrast={contrast} data-workspace={launched}>
    {!launched && <div className="scenery" aria-hidden="true">
      <img src="/scenes/ember.webp" alt="" fetchPriority="high"/>
    </div>}
    {launched
      ? <Suspense fallback={<div className="toast" role="status">{lang === 'ar' ? 'جارٍ الفتح…' : 'Opening workspace…'}</div>}><Workspace prefs={prefs} update={update} startRequested={startRequested}/></Suspense>
      : <Landing prefs={prefs} update={update} launch={start}/>}
    {storageFailed && <div className="toast" role="alert">{lang === 'ar' ? 'تعذر حفظ الإعدادات' : 'Preferences could not be saved.'}</div>}
  </div>
}
