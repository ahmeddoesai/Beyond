import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Check, ChevronDown, MicOff, Pause, Play, X } from 'lucide-react'
import { runDetector } from './frames'
import type { Lang } from '../preferences'
import type { FaceResult, FaceSample } from './face.worker'
import { commands, Phrase, recognize, repetitions, train, type Command, type Library, type Phase } from './match'
import './silent.css'

interface Props {
  video: HTMLVideoElement
  lang: Lang
  open: (command:Command) => void
}
type Mode = 'setup'|'train'|'active'|'failed'
type Cue = 'loading'|Phase|'similar'|'inconsistent'|'learned'|'unknown'|'matched'
const names = {
  notes:['Open Notes','افتح الملاحظات'], timer:['Open Timer','افتح المؤقّت'],
  calculator:['Open Calculator','افتح الحاسبة'], studio:['Open Studio','افتح الاستوديو'],
  settings:['Open Settings','افتح الإعدادات'],
}
const cues = {
  loading:['Starting lip tracking…','جارٍ تشغيل تتبع الشفاه…'],
  lost:['Face the camera alone','واجه الكاميرا بمفردك'],
  rest:['Relax and close your lips','أغلق شفتيك واسترخِ'],
  ready:['Ready','جاهز'], moving:['Tracking movement…','جارٍ تتبع الحركة…'],
  retry:['Try again a little slower','حاول مرة أخرى ببطء'],
  cooldown:['Pause briefly','توقف لحظة'],
  similar:['Too similar to another shortcut','تشبه اختصارًا آخر'],
  inconsistent:['Try to repeat the same movement','حاول تكرار الحركة نفسها'],
  learned:['Shortcut ready','الاختصار جاهز'],
  unknown:['No match','لم يتم التعرف على الحركة'],
  matched:['Opened','تم الفتح'],
}

function traceMouth(path: SVGPolygonElement, video:HTMLVideoElement, sample:FaceSample|null) {
  const w = window.innerWidth, h = window.innerHeight
  const scale = Math.max(w/video.videoWidth, h/video.videoHeight)
  const points = sample?.lips.map(p => ({
    x:w/2 + (.5-p.x)*scale*video.videoWidth,
    y:h/2 + (p.y-.5)*scale*video.videoHeight,
  }))
  if (!points?.length || !points.every(p => p.x>=0 && p.x<=w && p.y>=0 && p.y<=h)) {
    path.removeAttribute('points')
    return
  }
  path.setAttribute('points',points.map(p => p.x.toFixed(1)+','+p.y.toFixed(1)).join(' '))
  return sample!.features
}

export default function Silent({ video, lang, open }: Props) {
  const ar = lang === 'ar'
  const t = (en:string,arabic:string) => ar ? arabic : en
  const [mode,setMode] = useState<Mode>('setup')
  const [panel,setPanel] = useState(false)
  const [selected,setSelected] = useState<Command>('notes')
  const [library,setLibrary] = useState<Library>({})
  const [cue,setCue] = useState<Cue>('loading')
  const [last,setLast] = useState<Command>()
  const [paused,setPaused] = useState(false)
  const [progress,setProgress] = useState(0)
  const outline = useRef<SVGPolygonElement>(null)
  const pair = useRef(new Phrase())
  const waitUntil = useRef(0)
  const pending = useRef<Library>({})
  const trained = commands.filter(c => library[c]?.length === repetitions)
  const running = !paused && (mode === 'train' || (mode === 'active' && !panel))
  const title = t('Silent commands','الأوامر الصامتة')
  const label = names[selected][ar ? 1 : 0]
  const feedback = (value:Cue, now:number, ms:number) => {
    setCue(value)
    waitUntil.current = now + ms
    pair.current.reset(now,ms)
  }

  const processSample = useEffectEvent(({sample,time}:Extract<FaceResult,{type:'sample'}>) => {
    if (!running || !outline.current) return
    const features = traceMouth(outline.current,video,sample)
    if (time < waitUntil.current) return
    const result = pair.current.push(features,time)
    if (!result) {
      if (pair.current.phase === 'retry') feedback('retry',time,800)
      else setCue(pair.current.phase)
      return
    }
    if (mode === 'train') {
      const verdict = train({...library,...pending.current},selected,result)
      if (verdict !== 'ok') { feedback(verdict,time,1350); return }
      const patterns = [...(pending.current[selected] ?? []),result]
      pending.current[selected] = patterns
      setProgress(patterns.length)
      if (patterns.length === repetitions) {
        setLibrary({...library,[selected]:patterns})
        pending.current = {}
        setMode('active')
        setPanel(false)
        feedback('learned',time,1350)
      } else feedback('cooldown',time,610)
      return
    }
    const match = recognize(library,result)
    if (!match || document.querySelector('dialog[open]')) { feedback('unknown',time,850); return }
    open(match)
    setLast(match)
    feedback('matched',time,1550)
  })

  useEffect(() => {
    if (!running) return
    const reset = () => {
      pair.current.reset(performance.now())
      waitUntil.current = 0
      outline.current?.removeAttribute('points')
      setCue('lost')
    }
    const fail = () => { setMode('failed'); setPanel(true) }
    setCue('loading')
    try {
      const worker = new Worker(new URL('./face.worker.ts',import.meta.url),{type:'module'})
      return runDetector<Extract<FaceResult,{type:'sample'}>>(video,worker,45,data => processSample(data),reset,fail)
    } catch { fail() }
  },[video,running])

  function dismiss() {
    pending.current = {}
    // A cancelled rehearsal can share the worker with an earlier shortcut.
    if (mode === 'train' && trained.length) feedback('cooldown', performance.now(), 450)
    setPanel(false)
    setMode(trained.length ? 'active' : 'setup')
  }
  function begin() {
    pending.current = { [selected]:[] }
    setProgress(0)
    setPaused(false)
    setMode('train')
  }
  function clear() {
    pending.current = {}
    setLibrary({})
    setLast(undefined)
    setPaused(false)
    setPanel(false)
    setMode('setup')
  }
  const status = paused ? t('Paused','متوقف مؤقتًا') : cues[cue][ar ? 1 : 0]
  const active = mode === 'active' && !panel
  const pauseLabel = paused ? t('Resume silent commands','استئناف الأوامر') : t('Pause silent commands','إيقاف الأوامر مؤقتًا')
  return <>
    {!active && <button className="round silent-trigger" title={title} aria-label={title}
      data-gesture="" aria-expanded={panel} aria-pressed={running}
      onClick={() => panel ? dismiss() : setPanel(true)}>
      <MicOff size={18}/><span>{title}</span>
    </button>}
    {running && <svg aria-hidden="true" className="lip-contour"><polygon ref={outline}/></svg>}
    {panel && <section className="silent-panel panel" data-training={mode === 'train'} aria-label={title} onKeyDown={e => { if(e.key === 'Escape') dismiss() }}>
      <div className="split">
        <div className="silent-title"><MicOff size={17}/><h2>{title}</h2></div>
        <button data-gesture="" className="round" aria-label={t('Close setup','إغلاق الإعداد')} onClick={dismiss}><X size={16}/></button>
      </div>
      {mode === 'train' ? <>
        <div className="phrase-name split"><span dir="auto">“{label}”</span><span dir="ltr">{progress+1} / {repetitions}</span></div>
        <div className="repeats" aria-hidden="true">{[0,1,2].map(i =>
          <i key={i} className={i<progress ? 'done' : ''}/>)}</div>
        <strong role="status" data-mouth-state={cue}>{cue === 'ready' ? t('Mouth it now','حرّك شفتيك الآن') : status}</strong>
        <p>{t('Mouth the phrase silently, then rest with lips closed. Repeat three times, waiting for the cue each time.', 'ردّد العبارة بصمت ثم أغلق شفتيك. كرّرها ثلاث مرات وانتظر الإشارة في كل مرة.')}</p>
        <button data-gesture="" className="silent-link" onClick={dismiss}>{t('Cancel training','إلغاء التدريب')}</button>
      </> : <>
        {mode === 'failed' && <p role="alert">{t('Lip tracking is unavailable. Try restarting the camera.','تتبع الشفاه غير متاح. جرّب إعادة تشغيل الكاميرا.')}</p>}
        <p>{t('Teach Beyond a mouth movement to open an app. This experimental shortcut matches your examples and may misread similar movements.', 'درّب بيوند على حركة شفاه لفتح تطبيق. هذا اختصار تجريبي وقد يخلط بين الحركات المتشابهة.')}</p>
        <div className="phrases" role="group" aria-label={t('Phrase','العبارة')}>
          {commands.map(c => <button key={c} aria-pressed={selected === c} onClick={() => setSelected(c)}>
            {names[c][ar ? 1 : 0]}{trained.includes(c) && <Check size={14}/>}
          </button>)}
        </div>
        <small>{t('Lip tracking runs on this device. Stopping the camera clears the patterns. No audio or video is saved.', 'يعمل تتبّع الشفاه محليًا. تُمحى الأنماط عند إيقاف الكاميرا ولا يتم حفظ صوت أو فيديو.')}</small>
        <div className="split">
          <button className="primary compact" onClick={begin}>{trained.includes(selected) ? t('Retrain','إعادة التدريب') : t('Start training','ابدأ التدريب')}</button>
          {trained.length>0 && <button className="silent-link" data-no-hand="" onClick={clear}>{t('Forget all','مسح الكل')}</button>}
        </div>
      </>}
    </section>}
    {active && <div className="silent-status panel">
      <button className="silent-info" data-gesture="" onClick={() => setPanel(true)} aria-label={t('Manage shortcuts','إدارة الاختصارات')}>
        {cue === 'matched' && !paused ? <Check size={16}/> : <MicOff size={16}/>}
        <span role="status" data-mouth-state={paused ? 'paused' : cue}>
          {cue === 'matched' && last && !paused ? names[last][ar ? 1 : 0] : cue === 'ready' && !paused ? t('Mouth a shortcut','ردّد أمرًا بصمت') : status}
        </span>
        <ChevronDown size={13}/>
      </button>
      <button data-gesture="" title={pauseLabel} aria-label={pauseLabel} onClick={() => setPaused(!paused)}>
        {paused ? <Play size={14}/> : <Pause size={14}/>}
      </button>
      <button data-no-hand="" title={t('Stop and forget shortcuts','إيقاف ومسح الاختصارات')} aria-label={t('Stop and forget shortcuts','إيقاف ومسح الاختصارات')} onClick={clear}><X size={16}/></button>
    </div>}
  </>
}
