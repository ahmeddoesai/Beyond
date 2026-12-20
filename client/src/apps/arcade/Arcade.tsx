import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Gamepad2, Hand, MousePointer2, Play, Trophy, Users } from 'lucide-react'
import { readBest } from './engine/storage'
import { games } from './registry'
import './arcade.css'

const known = (id: string | undefined) => games.some(g => g.id === id)

/** Beyond Arcade: pick a game, then it fills the window. `initialGame` (e.g. from an assistant action) opens one directly. */
export function Arcade({ lang, initialGame }: { lang: 'en' | 'ar'; initialGame?: string }) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const [current, setCurrent] = useState<string | null>(() => known(initialGame) ? initialGame ?? null : null)
  const [requested, setRequested] = useState(initialGame)
  if (requested !== initialGame) {
    setRequested(initialGame)
    if (known(initialGame)) setCurrent(initialGame ?? null)
  }
  const grid = useRef<HTMLDivElement>(null)
  const returning = useRef<string | null>(null)

  useEffect(() => {
    if (current || !returning.current) return
    grid.current?.querySelector<HTMLButtonElement>(`[data-game="${returning.current}"]`)?.focus()
    returning.current = null
  }, [current])

  const card = games.find(g => g.id === current)
  if (card) {
    const Game = card.component
    return (
      <div className="arc-root">
        <Suspense fallback={<div className="arc-loading" role="status"><span className="arc-orb" style={{ '--from': card.from, '--to': card.to } as CSSProperties}><card.icon size={26} /></span>{t('Loading…', 'جارٍ التحميل…')}</div>}>
          <Game lang={lang} onExit={() => { returning.current = card.id; setCurrent(null) }} />
        </Suspense>
      </div>
    )
  }

  return (
    <div className="arc-root arc-picker" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="arc-head">
        <div className="arc-brand">
          <span className="arc-orb arc-logo"><Gamepad2 size={26} /></span>
          <div>
            <h2>{t('Beyond Arcade', 'أركيد بيوند')}</h2>
            <p>{t('Games you play with your hands. No controller, no headset.', 'ألعاب تلعبها بيديك. بلا يد تحكم وبلا نظارة.')}</p>
          </div>
        </div>
        <ul className="arc-tips" aria-label={t('How to play', 'طريقة اللعب')}>
          <li><Hand size={17} />{t('Raise a hand to steer, no pinch needed', 'ارفع يدك لتتحكم، دون قرص')}</li>
          <li><Users size={17} />{t('Two hands, two players', 'يدان، لاعبان')}</li>
          <li><MousePointer2 size={17} />{t('Mouse, touch and keys work too', 'الفأرة واللمس والمفاتيح تعمل أيضًا')}</li>
        </ul>
      </header>
      <div className="arc-grid" ref={grid}>
        {games.map(g => {
          const best = readBest(g.id), title = t(g.en, g.ar)
          return (
            <button key={g.id} type="button" className="arc-card" data-game={g.id} data-gesture=""
              style={{ '--from': g.from, '--to': g.to } as CSSProperties}
              aria-label={t(`Play ${title}`, `العب ${title}`)} aria-describedby={`arc-blurb-${g.id}`}
              onClick={() => setCurrent(g.id)}>
              <span className="arc-card-art"><span className="arc-orb"><g.icon size={30} /></span></span>
              <span className="arc-card-text">
                <strong>{title}</strong>
                <span id={`arc-blurb-${g.id}`}>{t(g.blurbEn, g.blurbAr)}</span>
              </span>
              <span className="arc-card-foot">
                <span className="arc-best"><Trophy size={15} />{best > 0 ? <bdi>{best.toLocaleString('en')}</bdi> : t('No best yet', 'لا رقم بعد')}</span>
                <span className="arc-play"><Play size={16} />{t('Play', 'العب')}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
