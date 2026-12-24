import { useEffect, useState, type ReactNode } from 'react'
import {
  Accessibility, Check, Cpu, Gauge, Hand, Info, Keyboard, Languages, LayoutPanelLeft, Mic, MicOff, Mountain, MousePointer2, Palette,
  ShieldCheck, Sparkles, Undo2, type LucideIcon,
} from 'lucide-react'
import { accents, defaults, scenes, type DockPosition, type PerfMode, type Preferences, type UpdatePreferences, type Lang } from './preferences'
import type { Quality } from './gestures/engine'
import { DEFAULT_WORD, naming, tidyWord, wordProblem } from './ai/handsfree/word'
import { useHandsSummary } from './gestures/HandsLayer'
import { registry } from './registry'
import { apps as allApps } from './windows/layout'
import { handsStore } from './gestures/store'
import './settings.css'

type Section = 'look' | 'space' | 'dock' | 'hands' | 'ai' | 'speed' | 'access' | 'language' | 'privacy'

function Slider({ label, value, min, max, step, format, onChange }: {
  label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void
}) {
  return <label className="set-slider">
    <span><b>{label}</b><output>{format(value)}</output></span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))}/>
  </label>
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <div className="set-row">
    <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
    <button role="switch" className="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)}/>
  </div>
}

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void
}) {
  return <div className="set-choice" role="group" aria-label={label}>
    <b>{label}</b>
    <div>{options.map(([key, text]) => <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}</div>
  </div>
}

function FrameRate({ lang }: { lang: Lang }) {
  const [fps, setFps] = useState<number>()
  useEffect(() => {
    let frame = 0, start = 0, count = 0
    const tick = (time: number) => {
      start ||= time
      count++
      if (time - start >= 1000) { setFps(Math.round(count * 1000 / (time - start))); start = time; count = 0 }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])
  return <div className="set-row"><span><b>{lang === 'ar' ? 'معدل الإطارات الآن' : 'Frame rate now'}</b></span><output dir="ltr">{fps ? `${fps} FPS` : '…'}</output></div>
}

function HandsStatus({ lang }: { lang: Lang }) {
  const { status, sides } = useHandsSummary()
  const ar = lang === 'ar'
  const engine = handsStore.get().gpu ? 'GPU' : 'CPU'
  const text = status === 'off' ? (ar ? 'الكاميرا متوقفة' : 'Camera off')
    : status === 'loading' ? (ar ? 'جارٍ التحميل…' : 'Loading…')
    : status === 'error' ? (ar ? 'غير متاح على هذا الجهاز' : 'Unavailable on this device')
    : status === 'paused' ? (ar ? 'متوقف مؤقتًا' : 'Paused')
    : `${sides.length ? (ar ? `${sides.length} يد في الصورة` : `${sides.length} hand${sides.length > 1 ? 's' : ''} tracked`) : (ar ? 'لا توجد يد في الصورة' : 'No hands in view')} · ${engine}`
  return <div className="set-row"><span><b>{ar ? 'الحالة' : 'Status'}</b></span><output>{text}</output></div>
}

function WakeWord({ value, lang, onSave }: { value: string; lang: Lang; onSave: (word: string) => void }) {
  const t = (en: string, ar: string) => lang === 'en' ? en : ar
  const [draft, setDraft] = useState(value)
  const save = (word: string) => { setDraft(word); onSave(word) }
  const problem = draft.trim() ? wordProblem(draft) : null
  const why = problem && {
    letters: t('Use one or two words in English letters only.', 'استخدم كلمة أو كلمتين بحروف إنجليزية فقط.'),
    short: t('Too short. Words under 4 letters are easily confused with others.', 'قصيرة جدًا. الكلمات الأقصر من 4 أحرف يسهل الخلط بينها وبين غيرها.'),
    long: t('Too long. Use 20 letters or fewer.', 'طويلة جدًا. استخدم 20 حرفًا أو أقل.'),
    common: t('Too common. It would start questions during ordinary talk.', 'شائعة جدًا. قد تبدأ أسئلة أثناء الحديث العادي.'),
  }[problem]
  return <form className="set-row set-word" onSubmit={event => { event.preventDefault(); if (!wordProblem(draft)) save(tidyWord(draft)) }}>
    <span>
      <label htmlFor="wake-word"><b>{t('Wake word', 'كلمة النداء')}</b></label>
      <small id="wake-word-hint">{why || t('Say it with or without “Hey” in front. Beyond is the tested word. Others may be missed more often or start a question by mistake.', 'قلها وحدها أو مع «Hey» قبلها. Beyond هي الكلمة المختبَرة. قد لا تُسمع الكلمات الأخرى دائمًا أو قد تبدأ سؤالًا بالخطأ.')}</small>
    </span>
    <div>
      <input id="wake-word" dir="ltr" value={draft} maxLength={30} autoComplete="off" spellCheck={false}
        aria-describedby="wake-word-hint" aria-invalid={!!problem} onChange={event => setDraft(event.target.value)}/>
      <button className="set-button" disabled={!!wordProblem(draft) || tidyWord(draft) === value}>{t('Save', 'حفظ')}</button>
      {value !== DEFAULT_WORD && <button type="button" className="set-button" onClick={() => save(DEFAULT_WORD)}><Undo2 size={15}/>{t('Use Beyond', 'استخدم Beyond')}</button>}
    </div>
  </form>
}

export function Settings({ cameraOnly, prefs, update, quality }: { cameraOnly: boolean; prefs: Preferences; update: UpdatePreferences; quality: Quality }) {
  const { lang } = prefs
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => naming(ar ? arabic : en, prefs.wakeWord)
  const [section, setSection] = useState<Section>('look')
  const [confirmReset, setConfirmReset] = useState(false)
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const sections: [Section, LucideIcon, string][] = [
    ['look', Palette, t('Appearance', 'المظهر')],
    ['space', Mountain, t('Environment', 'البيئة')],
    ['dock', LayoutPanelLeft, t('Dock', 'الشريط')],
    ['hands', Hand, t('Hands', 'اليدان')],
    ['ai', Sparkles, t('Beyond AI', 'بيوند الذكي')],
    ['speed', Gauge, t('Performance', 'الأداء')],
    ['access', Accessibility, t('Accessibility', 'إمكانية الوصول')],
    ['language', Languages, t('Language', 'اللغة')],
    ['privacy', ShieldCheck, t('Privacy & data', 'الخصوصية والبيانات')],
  ]
  const qualityName = { high: t('High', 'عالية'), medium: t('Balanced', 'متوازنة'), low: t('Battery', 'موفّرة') }[quality]

  let body: ReactNode
  if (section === 'look') body = <>
    <div className="set-group">
      <b>{t('Accent colour', 'لون التمييز')}</b>
      <div className="swatches">
        <button className="swatch auto" aria-pressed={!prefs.accent} onClick={() => update({ accent: '' })} title={t('Match the environment', 'مطابقة البيئة')}>
          {!prefs.accent && <Check size={16}/>}<span>{t('Auto', 'تلقائي')}</span>
        </button>
        {accents.map(color => <button key={color} className="swatch" style={{ background: color }} aria-pressed={prefs.accent === color}
          aria-label={color} onClick={() => update({ accent: color })}>{prefs.accent === color && <Check size={16}/>}</button>)}
        <label className="swatch custom" title={t('Custom colour', 'لون مخصص')}>
          <input type="color" value={prefs.accent || scenes[prefs.scene].color} onChange={e => update({ accent: e.target.value })} aria-label={t('Custom colour', 'لون مخصص')}/>
        </label>
      </div>
    </div>
    <Slider label={t('Glass tint', 'عتمة الزجاج')} value={prefs.tint} min={0} max={1} step={0.05} format={pct} onChange={tint => update({ tint })}/>
    <Slider label={t('Glass blur', 'ضبابية الزجاج')} value={prefs.blur} min={0} max={48} step={1} format={v => `${v}px`} onChange={blur => update({ blur })}/>
    <Slider label={t('Window corners', 'استدارة الزوايا')} value={prefs.radius} min={14} max={44} step={1} format={v => `${v}px`} onChange={radius => update({ radius })}/>
    <Slider label={t('Spatial curve', 'الانحناء المكاني')} value={prefs.curve} min={0} max={1} step={0.05} format={pct} onChange={curve => update({ curve })}/>
    <Slider label={t('Content size', 'حجم المحتوى')} value={prefs.textSize} min={0.85} max={1.3} step={0.05} format={pct} onChange={textSize => update({ textSize })}/>
    <Toggle label={t('Clock on the desk', 'الساعة على سطح المكتب')} value={prefs.clock} onChange={clock => update({ clock })}/>
  </>
  else if (section === 'space') body = <>
    {cameraOnly ? <p className="set-note">{t('Your live camera is the background. For other backgrounds, launch standard mode.', 'يعرض وضع الكاميرا فقط صورتك مباشرة. يوفر الوضع العادي خلفيات أخرى.')}</p> : <>
    <div className="scene-grid">{scenes.map(({ id, en, ar: arabic }, i) =>
      <button key={id} aria-pressed={prefs.scene === i} onClick={() => update({ scene: i })}>
        <img src={'/scenes/' + id + '.webp'} alt=""/>
        {i === prefs.scene && <Check size={15}/>}
        <span>{ar ? arabic : en}</span>
      </button>)}</div>
    <Slider label={t('Immersion', 'الانغماس')} value={prefs.immersion} min={0} max={1} step={0.05}
      format={v => v === 0 ? t('Your room', 'غرفتك') : v === 1 ? t('Full', 'كامل') : pct(v)} onChange={immersion => update({ immersion })}/>
    <p className="set-note">{t('At 0 you see your room through the camera, like passthrough. Turn it up to bring the environment around you.', 'عند الصفر ترى غرفتك عبر الكاميرا. ارفعه لتحيط بك البيئة.')}</p>
    </>}
    <Toggle label={t('Camera and hands', 'الكاميرا واليدان')} hint={t('Hand tracking runs on your device and stops when the tab is hidden.', 'يعمل تتبّع اليدين على جهازك ويتوقف عند إخفاء علامة التبويب.')} value={prefs.camera} onChange={camera => update({ camera })}/>
  </>
  else if (section === 'dock') body = <>
    <Toggle label={t('Show dock', 'إظهار الشريط')} value={prefs.showDock} onChange={showDock => update({ showDock })}/>
    <Choice<DockPosition> label={t('Position', 'الموضع')} value={prefs.dock} onChange={dock => update({ dock })}
      options={[['left', t('Left', 'يسار')], ['right', t('Right', 'يمين')], ['top', t('Top', 'أعلى')], ['bottom', t('Bottom', 'أسفل')]]}/>
    <Slider label={t('Icon size', 'حجم الأيقونات')} value={prefs.dockSize} min={40} max={72} step={2} format={v => `${v}px`} onChange={dockSize => update({ dockSize })}/>
    <div className="set-group">
      <b>{t('Apps in the dock', 'التطبيقات في الشريط')}</b>
      <div className="set-pins">{allApps.map(id => {
        const pinned = prefs.pinned ? prefs.pinned.includes(id) : id !== 'help' && id !== 'plans'
        const Icon = registry[id].icon
        return <button key={id} aria-pressed={pinned} onClick={() => {
          const current = prefs.pinned ?? allApps.filter(app => app !== 'help' && app !== 'plans')
          update({ pinned: pinned ? current.filter(app => app !== id) : [...current, id] })
        }}><Icon size={16}/>{lang === 'ar' ? registry[id].ar : registry[id].en}</button>
      })}</div>
    </div>
  </>
  else if (section === 'hands') body = <>
    <HandsStatus lang={lang}/>
    <Toggle label={t('Use both hands', 'استخدام اليدين معًا')} hint={t('Two cursors; pinch a window with both hands to resize it.', 'مؤشران؛ اضمم النافذة بيديك لتغيير حجمها.')} value={prefs.twoHands} onChange={twoHands => update({ twoHands })}/>
    <Slider label={t('Pinch sensitivity', 'حساسية الضم')} value={prefs.sensitivity} min={0} max={1} step={0.05} format={pct} onChange={sensitivity => update({ sensitivity })}/>
    <Slider label={t('Steadiness', 'الثبات')} value={prefs.smoothing} min={0} max={1} step={0.05} format={pct} onChange={smoothing => update({ smoothing })}/>
    <Slider label={t('Reach', 'المدى')} value={prefs.reach} min={0.5} max={1} step={0.02}
      format={v => v >= 0.99 ? t('On fingertip', 'على طرف الإصبع') : pct(v)} onChange={reach => update({ reach })}/>
    <Toggle label={t('Swipe gestures', 'إيماءات التمرير')} hint={t('Open hand: up for Home, down to tuck a window away, sideways to switch windows.', 'يد مفتوحة: للأعلى للرئيسية، للأسفل لإخفاء نافذة، جانبيًا للتبديل.')} value={prefs.swipe} onChange={swipe => update({ swipe })}/>
    <Toggle label={t('Show hand skeleton', 'إظهار هيكل اليد')} value={prefs.skeleton} onChange={skeleton => update({ skeleton })}/>
    <ul className="set-tips">
      <li><MousePointer2 size={16}/>{t('Aim the ring with your thumb and index finger. Lower Reach to get to the screen edges sooner.', 'وجّه الحلقة بالإبهام والسبابة. قلل المدى للوصول إلى الحواف بسهولة.')}</li>
      <li><Hand size={16}/>{t('Pinch to click. Pinch and hold the bar under a window to move it.', 'اضمم للنقر. اضمم الشريط أسفل النافذة لتحريكها.')}</li>
      <li><Sparkles size={16}/>{t('Pinch and drag in Whiteboard to draw in the air.', 'اضمم واسحب في السبورة للرسم في الهواء.')}</li>
    </ul>
  </>
  else if (section === 'ai' && cameraOnly) body = <p className="set-note">{t('The microphone is off in camera-only mode. Choose Silent commands in the top bar to teach a shortcut.', 'يبقى الميكروفون متوقفًا في وضع الكاميرا فقط. اختر الأوامر الصامتة من الشريط العلوي لتدريب اختصار.')}</p>
  else if (section === 'ai') body = <>
    <Toggle label={t('Voice Activation', 'التنشيط الصوتي')} value={prefs.voice} onChange={voice => update({ voice })}
      hint={t('Say “Beyond” and your question, hands-free. The microphone stays on while the workspace is open.', 'قل «Beyond» ثم سؤالك دون استخدام يديك. يبقى الميكروفون قيد التشغيل أثناء فتح مساحة العمل.')}/>
    <WakeWord value={prefs.wakeWord} lang={lang} onSave={wakeWord => update({ wakeWord })}/>
    <ul className="set-tips">
      <li><Mic size={16}/>{t('“Beyond, how does a black hole work?” The answer appears as text and visuals, never spoken aloud. Escape cancels.', '«Beyond، كيف يعمل الثقب الأسود؟» تظهر الإجابة نصًا ورسومًا ولا تُقرأ بصوت عالٍ. اضغط Escape للإلغاء.')}</li>
      <li><ShieldCheck size={16}/>{t('The wake word is detected on this device. Only what you say from “Beyond” on, with up to a second before it, is sent to be transcribed and answered. If another word is mistaken for “Beyond”, that sentence may be sent too. Beyond never stores recordings.', 'يُكتشف نداء «Beyond» على جهازك. لا يُرسل إلا ما تقوله بدءًا من «Beyond»، مع ما يصل إلى ثانية قبله، لتحويله إلى نص والإجابة عنه. إذا التبست كلمة أخرى بـ«Beyond» فقد تُرسل تلك الجملة أيضًا. لا يحفظ بيوند التسجيلات أبدًا.')}</li>
      <li><MicOff size={16}/>{t('Listening stops when you turn this off, leave the workspace or switch to another tab.', 'يتوقف الاستماع عند إيقاف هذا الخيار أو مغادرة مساحة العمل أو الانتقال إلى علامة تبويب أخرى.')}</li>
    </ul>
  </>
  else if (section === 'speed') body = <>
    <Choice<PerfMode> label={t('Mode', 'الوضع')} value={prefs.perf} onChange={perf => update({ perf })}
      options={[['auto', t('Adaptive', 'تكيّفي')], ['high', t('High', 'عالية')], ['balanced', t('Balanced', 'متوازنة')], ['battery', t('Battery', 'موفّرة')]]}/>
    <div className="set-row"><span><b>{t('Quality now', 'الجودة الآن')}</b><small>{prefs.perf === 'auto' ? t('Adaptive lowers glass, motion and tracking when the device struggles.', 'يخفف الوضع التكيفي الزجاج والحركة والتتبع عند بطء الجهاز.') : ''}</small></span><output><Cpu size={15}/> {qualityName}</output></div>
    <FrameRate lang={lang}/>
  </>
  else if (section === 'access') body = <>
    <Toggle label={t('Reduce motion', 'تقليل الحركة')} value={prefs.reduced} onChange={reduced => update({ reduced })}/>
    <Toggle label={t('Reduce transparency', 'تقليل الشفافية')} value={prefs.solid} onChange={solid => update({ solid })}/>
    <Toggle label={t('High contrast', 'تباين عالٍ')} value={prefs.contrast} onChange={contrast => update({ contrast })}/>
    <ul className="set-tips"><li><Keyboard size={16}/>{t('Tab to a window title. Arrows move it, Shift + arrows resize, Enter maximizes.', 'انتقل إلى عنوان النافذة بـ Tab. الأسهم للتحريك، وShift مع الأسهم لتغيير الحجم، وEnter للتكبير.')}</li></ul>
  </>
  else if (section === 'language') body = <>
    <Choice<Lang> label={t('Language', 'اللغة')} value={lang} onChange={value => update({ lang: value })} options={[['en', 'English'], ['ar', 'العربية']]}/>
  </>
  else body = <>
    <p className="set-note">{t('You use Beyond as a guest. Notes, layouts and settings stay in this browser. Hand tracking runs on this device; the video is never recorded or uploaded.', 'تستخدم بيوند كضيف. تبقى الملاحظات والترتيب والإعدادات في هذا المتصفح. يعمل تتبع اليدين على جهازك ولا يُسجَّل الفيديو أو يُرفع.')}</p>
    {cameraOnly ? <p className="set-note">{t('The microphone is off. Training examples stay in memory until you stop the camera. Sending a camera question shares one image with Beyond AI.', 'الميكروفون متوقف. تبقى أمثلة التدريب في الذاكرة حتى إيقاف الكاميرا. يشارك سؤال الكاميرا صورة واحدة مع بيوند الذكي.')}</p> :
    <p className="set-note">{t('The microphone is off unless you use the mic button in Beyond AI or turn on Voice Activation. With Voice Activation, the wake word is detected on this device, and only what you say from it on (or from a word mistaken for it), with up to a second before it, is sent to Beyond AI. Beyond never stores recordings.', 'الميكروفون متوقف ما لم تستخدم زر الميكروفون في بيوند الذكي أو تشغّل التنشيط الصوتي. مع التنشيط الصوتي يُكتشف النداء على جهازك، ولا يُرسل إلى بيوند الذكي إلا ما تقوله بدءًا منه (أو من كلمة التبست به)، مع ما يصل إلى ثانية قبله. لا يحفظ بيوند التسجيلات أبدًا.')}</p>}
    <div className="set-row"><span><b>{t('Beyond AI', 'بيوند الذكي')}</b></span><output>{t('Adaption, with Cloudflare Workers AI for voice and backup. Free daily credits', 'Adaption، مع ذكاء Cloudflare للصوت وكبديل احتياطي. رصيد يومي مجاني')}</output></div>
    <div className="set-row"><span><b>{t('Reset settings', 'إعادة ضبط الإعدادات')}</b><small>{t('Back to the defaults. Your notes stay.', 'العودة إلى الافتراضي. تبقى ملاحظاتك.')}</small></span>
      {confirmReset
        ? <button className="set-danger" onClick={() => { update({ ...defaults, lang }); setConfirmReset(false) }}><Undo2 size={15}/>{t('Confirm reset', 'تأكيد')}</button>
        : <button className="set-button" onClick={() => setConfirmReset(true)}>{t('Reset', 'إعادة ضبط')}</button>}
    </div>
    <div className="set-row"><span><b>{t('About', 'حول')}</b></span><output><Info size={15}/> Beyond · ForgeHacks 2026</output></div>
  </>

  return <div className="settings">
    <nav className="set-nav" aria-label={t('Settings sections', 'أقسام الإعدادات')}>
      {sections.map(([key, Icon, label]) => <button key={key} aria-current={section === key ? 'page' : undefined} onClick={() => setSection(key)}>
        <Icon size={18}/><span>{label}</span>
      </button>)}
    </nav>
    <section className="set-body" aria-label={sections.find(([key]) => key === section)?.[2]}>
      <h2>{sections.find(([key]) => key === section)?.[2]}</h2>
      {body}
    </section>
  </div>
}

export function Help({ cameraOnly, lang, word }: { cameraOnly: boolean; lang: Lang; word: string }) {
  const t = (en: string, ar: string) => naming(lang === 'en' ? en : ar, word)
  const items: [LucideIcon, string, string][] = [
    [Hand, t('Your hands are the mouse', 'يداك هما الفأرة'), t('Raise your hands and aim each ring with your thumb and index finger. Pinch to click. In Settings → Hands, lower Reach to make the edges easier to reach.', 'ارفع يديك ووجّه كل حلقة بالإبهام والسبابة. اضمم للنقر. في الإعدادات ← اليدان، قلّل المدى للوصول إلى الحواف بسهولة.')],
    [LayoutPanelLeft, t('Move and resize', 'التحريك وتغيير الحجم'), t('Pinch the bar under a window to move it. Pinch a window with both hands and pull apart to make it bigger. With a mouse, drag the title or the bar, and drag edges to resize.', 'اضمم الشريط أسفل النافذة لتحريكها. اضمم النافذة بيديك وباعد بينهما لتكبيرها. بالفأرة، اسحب العنوان أو الشريط، واسحب الحواف لتغيير الحجم.')],
    [Sparkles, t('Swipe', 'التمرير'), t('Sweep an open hand up for Home, down to tuck a window away, left or right to switch windows.', 'مرّر يدًا مفتوحة للأعلى للشاشة الرئيسية، وللأسفل لإخفاء نافذة، ولليسار أو اليمين للتبديل بين النوافذ.')],
    [MicOff, t('Silent commands', 'الأوامر الصامتة'), t('Select Silent commands in the top bar. Train “Open Notes” three times, closing your lips between attempts. Mouth it again to open Notes. Similar movements can trigger it. Stopping the camera forgets your examples.', 'اختر الأوامر الصامتة من الأعلى. درّب «افتح الملاحظات» ثلاث مرات وأغلق شفتيك بين المحاولات. كرّرها لفتح التطبيق. قد تتشابه الحركات. إيقاف الكاميرا يمسح الأمثلة.')],
    [Mic, t('Ask out loud', 'اسأل بصوتك'), t('Turn on Voice Activation in Settings → Beyond AI, then say “Beyond” and your question in one breath. The green microphone in the top bar shows it is on; Escape cancels a question.', 'شغّل التنشيط الصوتي من الإعدادات ← بيوند الذكي، ثم قل «Beyond» وسؤالك دفعة واحدة. يدل الميكروفون الأخضر في الشريط العلوي على أنه يعمل، وEscape يلغي السؤال.')],
    [Keyboard, t('Keyboard', 'لوحة المفاتيح'), t('Tab to a title. Arrows move, Shift + arrows resize, Enter maximizes and restores. Escape closes Home.', 'انتقل إلى العنوان بـ Tab. الأسهم للتحريك، وShift مع الأسهم لتغيير الحجم، وEnter للتكبير والاستعادة. Escape يغلق الرئيسية.')],
    [ShieldCheck, t('Private by design', 'خصوصية في التصميم'), cameraOnly ? t('The microphone stays off. Hand and mouth movements are processed on this device. You can stop the camera in the top bar.', 'يبقى الميكروفون متوقفًا. تُعالَج حركات اليدين والشفاه على جهازك. يمكنك إيقاف الكاميرا من الشريط العلوي.') : t('Hand tracking runs on this device. Video is never recorded or uploaded. Wake-word detection runs here too; only what you say from “Beyond” on, with up to a second before it, is sent. Turn the camera or voice off any time from the top bar.', 'يعمل تتبع اليدين على جهازك. لا يُسجَّل الفيديو ولا يُرفع. كذلك يُكتشف النداء محليًا ولا يُرسل إلا ما تقوله بدءًا من «Beyond»، مع ما يصل إلى ثانية قبله. أوقف الكاميرا أو الصوت متى شئت من الشريط العلوي.')],
  ]
  return <div className="prefs">{items.map(([Icon, heading, copy]) => !(cameraOnly && Icon === Mic) &&
    <section className="tip" key={heading}><Icon size={20}/><div><h3>{heading}</h3><p>{copy}</p></div></section>)}</div>
}
