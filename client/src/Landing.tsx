import { useState } from 'react'
import { ArrowLeft, ArrowRight, Hand, MicOff, Play, ShieldCheck, Video, ScanFace } from 'lucide-react'
import { Brand, Fullscreen, Language, Modal } from './Controls'
import type { Preferences, UpdatePreferences, Lang } from './preferences'

export function Guide({ lang, start, close }: { lang: Lang; start: () => void; close: () => void }) {
  const [page, setPage] = useState(0)
  const ar = lang === 'ar'
  const tips = [
    { Icon: Video, title: ar ? 'الكاميرا فقط' : 'Start with your camera',
      copy: ar ? 'اسمح للمتصفح بتشغيل الكاميرا. تبقى الصورة على جهازك ويظل الميكروفون متوقفًا. يمكنك إيقاف الكاميرا في أي وقت.' : 'Allow camera access to see your workspace over a live mirror view. Video stays on this device. The microphone stays off.' },
    { Icon: Hand, title: ar ? 'حرّك يديك' : 'Point, pinch and move',
      copy: ar ? 'أظهر كلتا يديك. أشر بسبابتك إلى تطبيق ثم ضمها إلى إبهامك وافتحهما لاختياره. اسحب النوافذ من شريط العنوان.' : 'Show both hands. Point the peach fingertip at an app, then pinch and release. Hold a pinch on the title to move a window or a corner to resize it.' },
    { Icon: ScanFace, title: ar ? 'افتح الملاحظات بصمت' : 'Open Notes silently',
      copy: ar ? 'من الأوامر الصامتة اختر «افتح الملاحظات» وحرّك شفتيك ثلاث مرات للتدريب. بعد ذلك كرّر الحركة لفتح التطبيق.' : 'Choose Silent commands. Train “Open Notes” three times, then mouth it again to open Notes. This experimental shortcut learns only the movements you teach it.' },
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
    <p>{ar ? 'تُعالَج الصورة وحركات اليدين على جهازك. يبدأ تتبّع الشفاه فقط عند بدء التدريب. تُمسح الأمثلة عند إيقاف الكاميرا. لا يطلب بيوند الوصول إلى الميكروفون.' : 'Video and tracking stay on this device. Silent commands use mouth movements only after you start training. Stopping the camera clears those examples. Beyond never requests microphone access.'}</p>
    <button className="primary compact" onClick={close}>{ar ? 'حسنًا' : 'Got it'}</button>
  </Modal>
}

export default function Landing({ prefs, update, launch }: { prefs: Preferences; update: UpdatePreferences; launch: () => void }) {
  const { lang } = prefs
  const ar = lang === 'ar'
  const [modal, setModal] = useState<'tour'|'privacy'|null>(null)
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
      <p>{ar ? 'حرّك نوافذك بيديك وافتح التطبيقات بحركة شفتيك. كل ذلك بكاميرتك فقط.' : 'Move windows with your hands. Teach Beyond to open apps when you silently mouth a phrase.'}</p>
      <div className="launch-row">
        <button className="primary launch" onClick={launch}>{ar ? 'شغّل الكاميرا' : 'Start camera'}{ar ? <ArrowLeft/> : <ArrowRight/>}</button>
        <button className="tour" onClick={() => setModal('tour')}><span className="round"><Play size={14} fill="currentColor"/></span>{ar ? 'جولة سريعة' : 'Take a tour'}</button>
      </div>
    </div>
    <footer className="foot split">
      <span><Video size={17}/>{ar ? 'المعالجة على جهازك' : 'Processed on this device'}</span>
      <span><MicOff size={17}/>{ar ? 'بدون ميكروفون' : 'No microphone'}</span>
    </footer>
    {modal === 'tour' && <Guide lang={lang} start={launch} close={() => setModal(null)}/>}
    {modal === 'privacy' && <Privacy lang={lang} close={() => setModal(null)}/>}
  </main>
}
