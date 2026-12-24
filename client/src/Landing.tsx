import { useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Hand, MicOff, Video, Play, ShieldCheck, AudioLines, VolumeX } from 'lucide-react'
import { Brand, Fullscreen, Language, Modal } from './Controls'
import { scenes, type Preferences, type UpdatePreferences, type Lang } from './preferences'
import { useAmbience } from './sound'

export function Guide({ lang, start, close }: { lang: Lang; start: () => void; close: () => void }) {
  const [page, setPage] = useState(0)
  const ar = lang === 'ar'
  const tips = [
    { Icon: Video, title: ar ? 'الكاميرا فقط' : 'Camera only',
      copy: ar ? 'اختر «شغّل الكاميرا» واسمح بالوصول إليها. تظهر نوافذك فوق صورتك مباشرةً. يبقى الميكروفون متوقفًا.' : 'Choose Start camera and allow video access. Your windows float over a live mirror view. The microphone stays off, even if you previously enabled voice activation.' },
    { Icon: Hand, title: ar ? 'جرّب الإيماءات' : 'Try your hands',
      copy: ar ? 'تبدأ الكاميرا عند الإطلاق. ارفع يدك واضمم الإبهام والسبابة للنقر، واضمم الشريط أسفل النافذة لتحريكها، واستخدم يديك معًا لتغيير الحجم.' : 'The camera starts when you launch. Raise a hand and pinch thumb and index to click, pinch the bar under a window to move it, and use both hands to resize. Mouse and keyboard always work too.' },
    { Icon: MicOff, title: ar ? 'افتح الملاحظات بصمت' : 'Open Notes silently',
      copy: ar ? 'اختر الأوامر الصامتة، ثم «افتح الملاحظات». حرّك شفتيك ثلاث مرات للتدريب. بعد إشارة الجاهزية، كرّر الحركة لفتح التطبيق.' : 'Choose Silent commands, then train “Open Notes” three times. Close your lips between attempts. Once ready, mouth the phrase again to open Notes.' },
  ]
  const { Icon, title, copy } = tips[page]
  return <Modal label={ar ? 'جولة سريعة' : 'Quick tour'} close={close} lang={lang}>
    <div className="tour-image"><Icon size={54} strokeWidth={1.35}/></div>
    <div className="tour-copy" aria-live="polite"><h2>{title}</h2><p>{copy}</p></div>
    <div className="split">
      <div className="steps">{tips.map((tip, i) => <button key={i} className={i === page ? 'current' : ''} aria-label={tip.title} onClick={() => setPage(i)} />)}</div>
      <button className="primary compact" onClick={() => page === 2 ? start() : setPage(page+1)}>
        {page === 2 ? (ar ? 'شغّل الكاميرا' : 'Start camera') : (ar ? 'التالي' : 'Next')}
        {ar ? <ArrowLeft size={17}/> : <ArrowRight size={17}/>}
      </button>
    </div>
  </Modal>
}

export function Privacy({ lang, close }: { lang: Lang; close: () => void }) {
  const ar = lang === 'ar'
  return <Modal label={ar ? 'الخصوصية' : 'Privacy'} close={close} lang={lang}>
    <ShieldCheck size={38} strokeWidth={1.5}/>
    <h2>{ar ? 'خصوصيتك في بيوند' : 'Your privacy in Beyond'}</h2>
    <p>{ar ? 'تعمل كضيف. تُحفظ الملاحظات والتفضيلات وترتيب النوافذ في هذا المتصفح فقط. يمكنك مسح بيانات الموقع لحذفها.' : 'You’re a guest. Your notes, preferences and layout are saved in this browser. Clear site data here to remove them.'}</p>
    <p>{ar ? 'تعمل إيماءات اليدين والشفاه على جهازك. يُمسح التدريب عند إيقاف الكاميرا. يبقى الميكروفون متوقفًا في وضع الكاميرا فقط. يمكنك إيقاف الكاميرا في أي وقت. ترسل أسئلة الكاميرا صورة واحدة أو جزءًا منها إلى ذكاء بيوند. في الوضع العادي فقط، اضغط مطولًا على الميكروفون للمحادثة، وللإملاء انقر لبدء التسجيل ثم انقر لإيقافه. يُرسل التسجيل لتحويله إلى نص بعد ٣٠ ثانية كحد أقصى. اضغط على Escape للإلغاء.' : 'Hands and silent commands run on this device. Stopping the camera clears training. Camera questions send one photo or crop to Beyond AI. Only standard mode can use the mic. Hold it to talk, or tap to start and tap again to stop. Clips of up to 30 seconds are sent for transcription. Press Escape to cancel.'}</p>
    <button className="primary compact" onClick={close}>{ar ? 'حسنًا' : 'Got it'}</button>
  </Modal>
}

export default function Landing({ prefs, update, launch }: { prefs: Preferences; update: UpdatePreferences; launch: () => void }) {
  const { lang, scene } = prefs
  const ar = lang === 'ar'
  const [modal, setModal] = useState<'tour'|'privacy'|null>(null)
  const audio = useAmbience()
  const sound = audio.failed ? (ar ? 'الصوت غير متاح' : 'Sound unavailable') : audio.playing ? (ar ? 'الصوت مفعّل' : 'Sound on') : (ar ? 'الصوت متوقف' : 'Sound off')
  function cycle(step: number) { update({ scene: (scene + step + scenes.length) % scenes.length }) }
  return <main className="landing">
    <header className="mast split">
      <Brand/>
      <nav className="controls" aria-label={ar ? 'التفضيلات' : 'Preferences'}>
        <button className="privacy plain" aria-label={ar ? 'الخصوصية' : 'Privacy'} onClick={() => setModal('privacy')}>
          <ShieldCheck size={18}/><span>{ar ? 'الخصوصية' : 'Privacy'}</span>
        </button>
        <Language lang={lang} change={lang => update({ lang })}/>
        <Fullscreen lang={lang}/>
      </nav>
    </header>
    <div className="intro">
      <h1>{ar ? 'أبعد من' : 'Beyond'}<br/>{ar ? 'الشاشة' : 'the screen'}<span>.</span></h1>
      <p>{ar ? 'حرّك النوافذ بيديك وعلّم بيوند فتح التطبيقات بحركة شفتيك. بالكاميرا فقط، دون ميكروفون.' : 'Move windows with both hands. Teach Beyond to open apps with a silent phrase. Just your camera, no microphone.'}</p>
      <div className="launch-row">
        <button className="primary launch" onClick={launch}>{ar ? 'شغّل الكاميرا' : 'Start camera'}{ar ? <ArrowLeft/> : <ArrowRight/>}</button>
        <button className="tour" onClick={() => setModal('tour')}><span className="round"><Play size={14} fill="currentColor"/></span>{ar ? 'جولة سريعة' : 'Take a tour'}</button>
      </div>
      <a className="standard-link" href="#workspace">{ar ? 'الوضع العادي بالإعدادات المحفوظة' : 'Standard mode with saved settings'}{ar ? <ArrowLeft size={15}/> : <ArrowRight size={15}/>}</a>
    </div>
    <footer className="foot split">
      <button className="sound" aria-label={sound} aria-pressed={audio.playing} disabled={audio.failed} onClick={audio.toggle}>
        <span className="round">{audio.playing ? <AudioLines size={18}/> : <VolumeX size={18}/>}</span>{sound}
      </button>
      <div className="carousel" dir="ltr">
        <div className="scene-details" aria-live="polite">
          <span>{scenes[scene][lang]}</span>
          <div aria-hidden="true">{scenes.map((_, i) => <i key={i} className={scene === i ? 'selected' : ''}/>)}</div>
        </div>
        <button className="round" aria-label={ar ? 'الخلفية السابقة' : 'Previous scene'} onClick={() => cycle(-1)}><ChevronLeft size={20}/></button>
        <button className="round" aria-label={ar ? 'الخلفية التالية' : 'Next scene'} onClick={() => cycle(1)}><ChevronRight size={20}/></button>
      </div>
    </footer>
    {modal === 'tour' && <Guide lang={lang} start={() => { setModal(null); launch() }} close={() => setModal(null)}/>}
    {modal === 'privacy' && <Privacy lang={lang} close={() => setModal(null)}/>}
  </main>
}
