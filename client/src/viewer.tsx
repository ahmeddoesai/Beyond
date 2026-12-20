import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Check, LoaderCircle, Share2 } from 'lucide-react'
import type { Artifact } from '@beyond/shared'
import { shareArtifact, useNickname, validNickname } from './apps/community'
import './viewer.css'

const SceneView = lazy(() => import('./ai/viewers/scene').then(m => ({ default: m.SceneView })))
const SimulationView = lazy(() => import('./ai/viewers/simulation').then(m => ({ default: m.SimulationView })))
const DiagramView = lazy(() => import('./ai/viewers/diagram').then(m => ({ default: m.DiagramView })))
const ChartView = lazy(() => import('./ai/viewers/chart').then(m => ({ default: m.ChartView })))
const MiniAppView = lazy(() => import('./ai/viewers/miniapp').then(m => ({ default: m.MiniAppView })))

type Lang = 'en' | 'ar'

/** Shares a creation to the Community Hub, asking for a name the first time. */
function ShareButton({ artifact, lang }: { artifact: Artifact; lang: Lang }) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const [nickname, saveNickname] = useNickname()
  const [state, setState] = useState<'idle' | 'naming' | 'sending' | 'done'>('idle')
  const [error, setError] = useState('')
  async function share(name: string) {
    setState('sending')
    setError('')
    const result = await shareArtifact(artifact, name)
    if (result.ok) setState('done')
    else { setState('idle'); setError(result.message) }
  }
  function submitName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = new FormData(event.currentTarget).get('nickname')
    const valid = typeof name === 'string' && validNickname(name)
    if (!valid || !saveNickname(valid)) { setError(t('Use 2–24 letters or numbers.', 'استخدم من 2 إلى 24 حرفًا أو رقمًا.')); return }
    void share(valid)
  }
  if (state === 'done') return <span className="viewer-shared"><Check size={15}/>{t('Shared to Community', 'نُشر في المجتمع')}</span>
  if (state === 'naming') return <form className="viewer-name" onSubmit={submitName}>
    <input name="nickname" autoFocus maxLength={24} placeholder={t('Your name in the Community', 'اسمك في المجتمع')} aria-label={t('Your name in the Community', 'اسمك في المجتمع')}/>
    <button type="submit"><Share2 size={15}/>{t('Share', 'نشر')}</button>
    {error && <small role="alert">{error}</small>}
  </form>
  return <>
    <button className="viewer-share" disabled={state === 'sending'} onClick={() => nickname ? void share(nickname) : setState('naming')}>
      {state === 'sending' ? <LoaderCircle size={15} className="spin"/> : <Share2 size={15}/>}{t('Share', 'نشر')}
    </button>
    {error && <small className="viewer-error" role="alert">{error}</small>}
  </>
}

/** The window that shows anything Beyond AI or the Community opens. */
export function ArtifactWindow({ artifact, lang }: { artifact: Artifact | null; lang: Lang }) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  if (!artifact) return <p className="viewer-empty">{t('Ask Beyond AI to make something, or open a creation from the Community.', 'اطلب من بيوند الذكي أن يصنع شيئًا، أو افتح عملًا من المجتمع.')}</p>
  let body
  switch (artifact.kind) {
    case 'scene': body = <SceneView key={artifact.id} data={artifact.data} title={artifact.title} lang={lang}/>; break
    case 'simulation': body = <SimulationView key={artifact.id} data={artifact.data} title={artifact.title} lang={lang}/>; break
    case 'diagram': body = <DiagramView key={artifact.id} data={artifact.data} title={artifact.title} lang={lang}/>; break
    case 'chart': body = <ChartView key={artifact.id} data={artifact.data} title={artifact.title} lang={lang}/>; break
    case 'mini_app': body = <MiniAppView key={artifact.id} data={artifact.data} title={artifact.title} lang={lang}/>; break
  }
  return <div className="viewer">
    <div className="viewer-bar"><b>{artifact.title}</b><ShareButton key={artifact.id} artifact={artifact} lang={lang}/></div>
    <div className="viewer-body"><Suspense fallback={<p className="viewer-empty">{t('Loading…', 'جارٍ التحميل…')}</p>}>{body}</Suspense></div>
  </div>
}
