import { useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, Download, FolderOpen, GitFork, PanelsTopLeft, Save, Trash2, Upload } from 'lucide-react'
import type { Lang } from '../preferences'
import { calculate, flow, formulaTool, readProjects, validateProject, type Project } from './content'
import './studio.css'

const key = 'beyond.projects.v1'
function load() {
  try { return { items:readProjects(localStorage.getItem(key)), ok:true } }
  catch { return { items:[], ok:false } }
}

// An arrow that draws itself in, then sends a pulse of light along its length every few seconds.
// `start` is when the first pulse leaves, in seconds; the node it reaches flashes as it lands.
function FlowLink({ start }: { start: number }) {
  return <svg className="flow-link" viewBox="0 0 20 44" aria-hidden="true" style={{ '--start': `${start}s` } as CSSProperties}>
    <circle cx="10" cy="4" r="2"/>
    <path className="line" d="M10 4v35" pathLength={1}/>
    <path className="head" d="M5.5 34.5 10 39l4.5-4.5" pathLength={1}/>
    <path className="pulse" d="M10 4v35" pathLength={1}/>
  </svg>
}

function Diagram({ project, lang }: { project: Extract<Project,{kind:'diagram'}>; lang: Lang }) {
  const { nodes, edges } = project.data
  const [selected, select] = useState(nodes[0].id)
  const current = nodes.find(node => node.id === selected)!
  const t = (en:string, ar:string) => lang === 'en' ? en : ar
  const connections = (outgoing: boolean) => edges.filter(e => (outgoing ? e.from : e.to) === selected).map((e,i) => {
    const node = nodes.find(n => n.id === (outgoing ? e.to : e.from))!
    return <button data-gesture="" key={i} onClick={() => select(node.id)}>
      {outgoing && <i className="flash" key={selected} aria-hidden="true"/>}
      {e.label && <small>{e.label}</small>}<bdi>{node.label}</bdi>
    </button>
  })
  const before = connections(false), after = connections(true)
  // The pulse runs down the flow as one wave: into this step first, then out of it.
  const out = before.length > 0 ? 1.56 : 0.6
  return <div className="diagram">
    <section className="flowboard" style={{ '--node': current.color ?? 'var(--accent)', '--start': `${out}s` } as CSSProperties}>
      {before.length > 0 && <><div>{before}</div><FlowLink key={'in' + selected} start={0.6}/></>}
      <strong aria-live="polite">
        {before.length > 0 && <i className="flash" key={selected} aria-hidden="true" style={{ '--start': '0.6s' } as CSSProperties}/>}
        <bdi>{current.label}</bdi>
      </strong>
      {after.length > 0 && <><FlowLink key={'out' + selected} start={out}/><div>{after}</div></>}
    </section>
    <label>{t('Explore a step','استكشف خطوة')}
      <select value={selected} onChange={e => select(e.target.value)}>
        {nodes.map((n,i) => <option key={n.id} value={n.id}>{i+1} · {n.label}</option>)}
      </select>
    </label>
  </div>
}

function MiniApp({ project, lang }: { project: Extract<Project,{kind:'mini_app'}>; lang: Lang }) {
  const {controls, outputs} = project.data
  const defaults = () => Object.fromEntries(controls.map(c => [c.id, Number(c.default)]))
  const [values, setValues] = useState<Record<string,number>>(defaults)
  return <div className="mini-form">
    {controls.map(c => {
      const update = (n:number) => setValues(prev => ({ ...prev, [c.id]:n }))
      return <label key={c.id}>
        <span className="split"><bdi>{c.label}</bdi>
          {c.type === 'toggle' ? <input type="checkbox" checked={!!values[c.id]} onChange={e => update(+e.target.checked)}/> :
            <bdi>{values[c.id]} {c.unit}</bdi>}
        </span>
        {c.type !== 'toggle' && <input type={c.type === 'slider' ? 'range' : 'number'} aria-label={c.label}
          dir="ltr" min={c.min} max={c.max} step={c.step} value={values[c.id]}
          onChange={e => {
            const n = e.target.valueAsNumber
            if (Number.isFinite(n)) update(Math.max(c.min,Math.min(c.max,n)))
          }}/>}
      </label>
    })}
    <div className="results">{outputs.map(o => <article key={o.id}>
      <span>{o.label}</span>
      <output dir="ltr">{calculate(o.formula,values,o.decimals)} {o.unit}</output>
      <code dir="ltr">{o.formula}</code>
    </article>)}</div>
    <button data-gesture="" className="tool" onClick={() => setValues(defaults())}>{lang === 'ar' ? 'إعادة ضبط' : 'Reset values'}</button>
  </div>
}

type Props = { lang: Lang; incoming?: Project; consumed: () => void }

export default function Studio({ lang, incoming, consumed }: Props) {
  const t = (en:string, ar:string) => lang === 'en' ? en : ar
  const [library, setLibrary] = useState(load)
  const [project, setProject] = useState<Project>()
  const [mode, setMode] = useState<Project['kind']>()
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState<string>()
  const picker = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const scroller = root.current?.closest('.bw-content')
    if (scroller) scroller.scrollTop = 0
  }, [project, mode, incoming])
  const [saved, setSaved] = useState(false)
  const storageError = t('Could not save here. Export a copy to keep your work.','تعذر الحفظ هنا. صدّر نسخة للاحتفاظ بعملك.')
  function store(items: Project[]) {
    try {
      if (!library.ok || items.length > 50) throw new Error('Cannot save')
      localStorage.setItem(key,JSON.stringify(items))
      setLibrary({ items, ok:true })
      setError('')
      return true
    } catch { setError(storageError); return false }
  }
  function open(value: Project, exists=false) {
    setProject(value); setError(''); setSaved(exists); setRemoving(undefined)
  }
  function build(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const field = (k: string) => String(data.get(k)).trim()
    try {
      open(mode === 'diagram' ? flow(field('title'), field('lines')) :
        formulaTool(field('title'), field('x'), field('y'), field('result'), field('formula')))
    } catch {
      setError(mode === 'diagram' ? t('Enter 2–100 steps, up to 80 characters each.','أدخل من خطوتين إلى ١٠٠ خطوة، بحد أقصى ٨٠ حرفًا لكل خطوة.') :
        t('Use only x, y, numbers and arithmetic in the formula.','استخدم فقط x و y والأرقام والعمليات الحسابية في المعادلة.'))
    }
  }
  async function importFile(file?:File) {
    if (!file) return
    try {
      if (file.size > 160000) throw new Error('Too large')
      const data = validateProject(JSON.parse(await file.text()))
      open({ ...data, id:'p' + crypto.randomUUID() })
    } catch { setError(t('Choose a valid Beyond diagram or mini-app JSON file under 160 KB.', 'اختر ملف JSON صالحًا لمخطط أو تطبيق مصغّر بحجم أقل من ١٦٠ كيلوبايت.')) }
  }
  function download(data:Project) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    const link = document.createElement('a')
    link.download = data.id + '.json'
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const back = () => { setProject(undefined); setMode(undefined); setError(''); setRemoving(undefined) }
  const kindLabel = (kind: Project['kind']) => kind === 'diagram' ? t('Diagram','مخطط') : t('Mini-app','تطبيق مصغّر')
  return <div className="studio" ref={root}>
    {incoming && <button className="tool main-tool" onClick={() => {open({ ...incoming, id: 'p' + crypto.randomUUID() }); consumed()}}>
      <FolderOpen size={16}/>{t('Open from assistant','فتح من المساعد')} · {incoming.title}
    </button>}
    {(mode || project) && <button className="studio-back" onClick={back}>
      {lang === 'ar' ? <ArrowRight size={16}/> : <ArrowLeft size={16}/>}{t('Library','المكتبة')}
    </button>}
    {error && <p role="alert">{error}</p>}
    {project ? <>
      <h2 dir="auto">{project.title}</h2>
      {project.kind === 'diagram' ? <Diagram key={project.id} project={project} lang={lang}/> :
        <MiniApp key={project.id} project={project} lang={lang}/>}
      <div className="studio-buttons">
        <button disabled={saved} className="tool main-tool" onClick={() => setSaved(store([project,...library.items]))}>
          {saved ? <Check size={15}/> : <Save size={15}/>}{saved ? t('Saved','تم الحفظ') : t('Save','حفظ')}
        </button>
        <button className="tool" onClick={() => download(project)}><Download size={15}/>{t('Export','تصدير')}</button>
      </div>
    </> : mode ? <form onSubmit={build}>
      <h2>{kindLabel(mode)}</h2>
      <label>{t('Title','العنوان')}<input name="title" maxLength={120} required dir="auto"/></label>
      {mode === 'diagram' ? <label>{t('Steps, one per line','الخطوات، كل خطوة في سطر')}
        <textarea name="lines" rows={5} required maxLength={8100} dir="auto" placeholder={t('Plan\nBuild\nTest','تخطيط\nبناء\nاختبار')}/>
      </label> : <>
        <div className="label-pair">{['x','y'].map(k => <label key={k}>{t('Slider','شريط')} {k}
          <input name={k} maxLength={60} required dir="auto" defaultValue={k}/></label>)}</div>
        <label>{t('Output name','اسم النتيجة')}<input name="result" required maxLength={60} dir="auto" defaultValue={t('Result','النتيجة')}/></label>
        <label>{t('Formula using x and y','معادلة باستخدام x و y')}<input name="formula" dir="ltr" maxLength={300} required placeholder="x * y"/></label>
      </>}
      <button className="tool main-tool">{t('Preview','معاينة')}</button>
    </form> : <>
      <h2>{t('Create a project','أنشئ مشروعًا')}</h2>
      <div className="studio-create">
        <button data-gesture="" onClick={() => {setError(''); setMode('diagram')}}><GitFork size={26}/>{kindLabel('diagram')}</button>
        <button data-gesture="" onClick={() => {setError(''); setMode('mini_app')}}><PanelsTopLeft size={26}/>{kindLabel('mini_app')}</button>
      </div>
      <div className="split"><h3>{t('Saved here','المحفوظات')}</h3>
        <button className="tool" onClick={() => picker.current?.click()}><Upload size={14}/>{t('Import','استيراد')}</button>
        <input type="file" accept=".json,application/json" ref={picker} hidden onChange={e => {void importFile(e.target.files?.[0]); e.target.value=''}}/>
      </div>
      {!library.ok ? <p role="alert">{storageError}</p> : !library.items.length && <p>{t('Save a project to reopen it in this browser.','احفظ مشروعك لإعادة فتحه في هذا المتصفح.')}</p>}
      {library.items.map(item => <div className="library-row" key={item.id}>
        <button data-gesture="" onClick={() => open(item,true)}><bdi>{item.title}</bdi><small>{kindLabel(item.kind)}</small></button>
        {removing === item.id ? <>
          <button className="tool" onClick={() => setRemoving(undefined)}>{t('Cancel','إلغاء')}</button>
          <button className="tool" onClick={() => store(library.items.filter(i => i.id !== item.id))}>{t('Delete','حذف')}</button>
        </> : <button aria-label={t('Delete project','حذف المشروع')} onClick={() => setRemoving(item.id)}><Trash2 size={16}/></button>}
      </div>)}
    </>}
  </div>
}
