import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Box, Camera, Check, Focus, Minus, Pause, Plus, RefreshCw, RotateCw, Tag } from 'lucide-react'
import type { SceneHandle } from './engine'
import type { SceneData } from './index'
import './scene.css'

type Status = 'loading' | 'ready' | 'lost' | 'unsupported' | 'error'

interface Props { data: SceneData; title: string; lang: 'en' | 'ar' }

const prefersReduced = (el?: Element | null) =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!el?.closest('[data-reduced="true"]')

/** The model is rebuilt only when the scene's content changes, not when the same data arrives as a new object. */
export function SceneView(props: Props) {
  return <Scene key={JSON.stringify(props.data)} {...props} />
}

function Scene({ data: initial, title, lang }: Props) {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const [data] = useState(initial)
  const stage = useRef<HTMLDivElement>(null)
  const engine = useRef<SceneHandle | null>(null)
  const labels = useRef<(HTMLElement | null)[]>([])
  const [status, setStatus] = useState<Status>('loading')
  const [generation, setGeneration] = useState(0)
  const [rotating, setRotating] = useState(() => (data.autoRotate ?? 0) > 0 && !prefersReduced())
  const rotatingNow = useRef(rotating)
  const [showLabels, setShowLabels] = useState(true)
  const [hint, setHint] = useState(true)
  const [saved, setSaved] = useState(false)
  const helpId = useId()
  const hasLabels = data.primitives.some((p) => p.label)

  useEffect(() => {
    const el = stage.current
    if (!el) return
    let disposed = false
    let handle: SceneHandle | null = null
    let onScreen = true
    let hintTimer = 0
    const sync = () => handle?.setActive(onScreen && !document.hidden)
    const resize = new ResizeObserver(([entry]) => handle?.resize(entry.contentRect.width, entry.contentRect.height))
    const visibility = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync() })
    const reduced = prefersReduced(el)
    if (reduced && rotatingNow.current) setRotating(false)
    setStatus('loading')
    import('./engine').then(({ mountScene }) => {
      if (disposed) return
      try {
        handle = mountScene(el, data, {
          reduced,
          autoRotate: data.autoRotate ?? 0,
          rotating: rotatingNow.current && !reduced,
          accent: getComputedStyle(el).getPropertyValue('--accent').trim(),
          labels: () => labels.current,
          onInteract: () => setHint(false),
          onLost: () => setStatus('lost'),
          onRestored: () => setGeneration((g) => g + 1),
        })
      } catch {
        setStatus('unsupported')
        return
      }
      engine.current = handle
      resize.observe(el)
      visibility.observe(el)
      document.addEventListener('visibilitychange', sync)
      setStatus('ready')
      hintTimer = window.setTimeout(() => setHint(false), 7000)
    }, () => { if (!disposed) setStatus('error') })
    return () => {
      disposed = true
      clearTimeout(hintTimer)
      resize.disconnect()
      visibility.disconnect()
      document.removeEventListener('visibilitychange', sync)
      handle?.dispose()
      engine.current = null
    }
  }, [data, generation])

  useEffect(() => {
    rotatingNow.current = rotating
    engine.current?.setAutoRotate(rotating)
  }, [rotating])

  async function screenshot() {
    const blob = await engine.current?.capture(showLabels && hasLabels)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'beyond-scene'}.png`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
    setSaved(true)
    setTimeout(() => setSaved(false), 1600)
  }

  const parts = data.primitives.length
  const shapeName: Record<SceneData['primitives'][number]['shape'], string> = {
    box: t('Box', 'مكعّب'), sphere: t('Sphere', 'كرة'), cylinder: t('Cylinder', 'أسطوانة'),
    cone: t('Cone', 'مخروط'), torus: t('Ring', 'حلقة'), plane: t('Plane', 'مستوى'),
  }

  if (status === 'unsupported') {
    return (
      <div className="scene-view" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="scene-fallback" role="note">
          <Box size={28} aria-hidden />
          <strong>{t('3D isn’t available on this device', 'العرض ثلاثي الأبعاد غير متاح على هذا الجهاز')}</strong>
          <p>{t('This browser can’t run WebGL 2. Here is what the model contains:', 'لا يدعم هذا المتصفح WebGL 2. هذه مكوّنات النموذج:')}</p>
          <ul>
            {data.primitives.slice(0, 40).map((p) => (
              <li key={p.id}><i style={{ background: p.color }} aria-hidden /><bdi>{p.label ?? shapeName[p.shape]}</bdi>{p.label && <small>{shapeName[p.shape]}</small>}</li>
            ))}
          </ul>
          {parts > 40 && <p>{t(`and ${parts - 40} more`, `و${parts - 40} أخرى`)}</p>}
        </div>
      </div>
    )
  }

  const bar = (label: string, onClick: () => void, icon: ReactNode, pressed?: boolean) => (
    <button type="button" data-gesture="" title={label} aria-label={label} aria-pressed={pressed} onClick={onClick} disabled={status !== 'ready'}>
      {icon}
    </button>
  )

  return (
    <div className="scene-view" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-labels={showLabels ? 'on' : 'off'}>
      <div
        ref={stage}
        className="scene-stage"
        data-hand-pointer=""
        tabIndex={0}
        role="application"
        aria-roledescription={t('3D viewer', 'عارض ثلاثي الأبعاد')}
        aria-label={`${title} · ${t(`${parts} parts`, `${parts} جزءًا`)}`}
        aria-describedby={helpId}
      >
        {data.primitives.map((p, i) => p.label && (
          <span key={p.id} ref={(node) => { labels.current[i] = node }} className="scene-label" style={{ '--dot': p.color } as CSSProperties} aria-hidden>
            <i /><span>{p.label}</span>
          </span>
        ))}
      </div>
      <p id={helpId} className="scene-sr">
        {t('Drag to orbit, right-drag or Shift-drag to pan, scroll or pinch with two hands to zoom. Arrow keys orbit, Shift with arrows pans, plus and minus zoom, 0 resets.',
          'اسحب للدوران، واسحب بالزر الأيمن أو مع Shift للتحريك، ومرّر أو اضمم بيديك للتكبير. الأسهم للدوران، وShift مع الأسهم للتحريك، و+ و− للتكبير، و0 لإعادة الضبط.')}
        {' '}{data.primitives.map((p) => p.label ?? shapeName[p.shape]).slice(0, 30).join(', ')}
      </p>

      <div className="scene-chip" aria-hidden><Box size={13} />{t(`${parts} parts`, `${parts} جزءًا`)}</div>

      {status === 'loading' && <div className="scene-status" role="status"><span className="scene-spinner" aria-hidden />{t('Building model…', 'جارٍ بناء النموذج…')}</div>}
      {(status === 'lost' || status === 'error') && (
        <div className="scene-status" role="alert">
          {status === 'lost' ? t('Graphics were reset. Restoring…', 'أُعيد ضبط الرسوميات. جارٍ الاستعادة…') : t('The 3D viewer didn’t load.', 'تعذّر تحميل العارض ثلاثي الأبعاد.')}
          <button type="button" data-gesture="" onClick={() => setGeneration((g) => g + 1)}><RefreshCw size={14} aria-hidden />{t('Try again', 'أعد المحاولة')}</button>
        </div>
      )}

      {status === 'ready' && (
        <p className="scene-hint" data-hidden={!hint} aria-hidden>
          {t('Drag to orbit · pinch or scroll to zoom', 'اسحب للدوران · اضمم أو مرّر للتكبير')}
        </p>
      )}

      <div className="scene-bar" role="toolbar" aria-label={t('3D view controls', 'عناصر التحكم بالعرض')}>
        {bar(rotating ? t('Stop turning', 'أوقف الدوران') : t('Turn slowly', 'دوران بطيء'), () => setRotating(!rotating), rotating ? <Pause size={16} aria-hidden /> : <RotateCw size={16} aria-hidden />, rotating)}
        {hasLabels && bar(t('Labels', 'التسميات'), () => setShowLabels(!showLabels), <Tag size={16} aria-hidden />, showLabels)}
        <span className="scene-divider" aria-hidden />
        {bar(t('Zoom in', 'تكبير'), () => engine.current?.zoom(0.75), <Plus size={17} aria-hidden />)}
        {bar(t('Zoom out', 'تصغير'), () => engine.current?.zoom(1 / 0.75), <Minus size={17} aria-hidden />)}
        {bar(t('Fit view', 'ملاءمة العرض'), () => engine.current?.reset(), <Focus size={16} aria-hidden />)}
        <span className="scene-divider" aria-hidden />
        {bar(saved ? t('Saved', 'تم الحفظ') : t('Save picture', 'حفظ صورة'), () => void screenshot(), saved ? <Check size={16} aria-hidden /> : <Camera size={16} aria-hidden />)}
      </div>
    </div>
  )
}
