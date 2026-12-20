import { useEffect, useState } from 'react'
import { Check, Hand, Keyboard, MicOff, MousePointer2, ShieldCheck, PanelsTopLeft, type LucideIcon } from 'lucide-react'
import { accents, type Preferences, type UpdatePreferences, type Lang } from './preferences'

function FrameCheck({ lang }: { lang: Lang }) {
  const [running, setRunning] = useState(false)
  const [fps, setFps] = useState<number>()
  useEffect(() => {
    if (!running) return
    let start = 0, count = 0, frame = 0
    const measure = (time: number) => {
      if (!start) start = time
      if (document.hidden) { setRunning(false); return }
      if (time - start >= 2500) {
        setFps(Math.round(count * 1000 / (time - start)))
        setRunning(false)
      } else {
        count++
        frame = requestAnimationFrame(measure)
      }
    }
    frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [running])
  return <div className="pref">
    <span>{lang === 'ar' ? 'معدل الإطارات الحالي' : 'Workspace frame rate'}</span>
    <button className="measure" disabled={running} onClick={() => { setFps(undefined); setRunning(true) }} aria-live="polite">
      {running ? '…' : fps !== undefined ? fps + ' FPS ↻' : lang === 'ar' ? 'قياس' : 'Measure'}
    </button>
  </div>
}

export function Settings({ prefs, update, hasAI }: { prefs: Preferences; update: UpdatePreferences; hasAI: boolean }) {
  const { lang, accent } = prefs
  const t = (en: string, ar: string) => lang === 'en' ? en : ar
  return <div className="prefs">
    <div className="pref"><span>{t('Accent color','اللون المميز')}</span>
      <div className="accent-picker">{accents.map(({ color, en, ar }, i) =>
        <button key={color} data-gesture="" style={{ background:color }} aria-label={t(en,ar)} aria-pressed={accent===i}
          onClick={() => update({ accent:i })}>{i===accent && <Check size={16}/>}</button>)}</div>
    </div>
    <div className="pref"><label htmlFor="locale">{t('Language', 'اللغة')}</label>
      <select id="locale" value={lang} onChange={e => update({ lang: e.target.value === 'ar' ? 'ar' : 'en' })}>
        <option value="en">English</option><option value="ar">العربية</option>
      </select>
    </div>
    {([['solid',t('Reduce transparency','تقليل الشفافية')],['reduced',t('Reduce motion','تقليل الحركة')],['contrast',t('High contrast','تباين عالٍ')]] as const).map(([k, label]) =>
      <div className="pref" key={k}><span>{label}</span>
        <button role="switch" className="switch" aria-checked={prefs[k]} aria-label={label} onClick={() => update({[k]:!prefs[k]})}/>
      </div>)}
    <FrameCheck lang={lang}/>
    <div className="pref"><span>{t('On-device assistant','المساعد على الجهاز')}</span><small>{hasAI ? t('Available', 'متاح') : t('Unavailable', 'غير متاح')}</small></div>
  </div>
}

export function Help({ lang }: { lang: Lang }) {
  const t = (en: string, ar: string) => lang === 'en' ? en : ar
  const items: [LucideIcon, string, string][] = [
    [PanelsTopLeft, t('Open an app', 'افتح تطبيقًا'),t('Select an app in the dock. Select it again to minimize or restore its window. Your layout is saved in this browser.', 'اختر تطبيقًا من الشريط، ثم انقر عليه ثانية لتصغيره أو استعادته. يحفظ هذا المتصفح ترتيب نوافذك.')],
    [MousePointer2, t('Move and resize', 'تحريك وتغيير الحجم'), t('Drag a title bar to move. Drag an edge to resize. Double-click the title to maximize or restore.', 'اسحب شريط العنوان للتحريك أو حافة النافذة لتغيير حجمها. انقر مرتين على العنوان للتكبير أو الاستعادة.')],
    [Keyboard, t('Keyboard controls', 'لوحة المفاتيح'),t('Tab to a title. Use arrows to move, Shift + arrows to resize, or Enter to maximize and restore.', 'انتقل إلى العنوان بمفتاح Tab. حرّك النافذة بالأسهم وغيّر حجمها بالأسهم مع Shift. اضغط Enter للتكبير أو الاستعادة.')],
    [Hand, t('Point and pinch', 'الإشارة والضم'), t('Show one or both hands. The peach hand controls the pointer. Pinch and release over an app to open it. Hold a pinch on a title to drag or a corner to resize.', 'أظهر يدًا أو يدين. تتحكم اليد البرتقالية بالمؤشر. ضمّ الإبهام والسبابة ثم افتحهما للاختيار. استمر في الضم فوق العنوان للتحريك أو الزاوية لتغيير الحجم.')],
    [MicOff, t('Silent commands','الأوامر الصامتة'), t('Choose Silent commands and train a phrase three times. Close your lips between attempts. Once ready, mouth it again to open the app. Similar movements can be misread. Stopping the camera clears all examples.', 'اختر الأوامر الصامتة ودرّب العبارة ثلاث مرات. أغلق شفتيك بين المحاولات. كرّرها بعد التدريب لفتح التطبيق. قد تختلط الحركات المتشابهة. إيقاف الكاميرا يمسح الأمثلة.')],
    [ShieldCheck,t('Private by default','خصوصية افتراضية'),t('Camera frames are processed here, on your device. Choose Stop camera at any time. The microphone stays off.', 'تتم معالجة الفيديو على هذا الجهاز. يمكنك إيقاف الكاميرا في أي وقت. يبقى الميكروفون متوقفًا.')],
  ]
  return <div className="prefs">{items.map(([Icon, heading, copy]) =>
    <section className="tip" key={heading}><Icon size={20}/><div><h3>{heading}</h3><p>{copy}</p></div></section>)}</div>
}
