import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { AppWindow, Atom, Box, ChartColumn, Check, CloudOff, Compass, Flag, Heart, Pencil, Sparkles, Trophy, UserRound, Workflow, X, type LucideIcon } from 'lucide-react'
import type { Artifact, ArtifactKind, Creation, Game, LeaderboardResponse } from '@beyond/shared'
import { fetchFeed, fetchLeaderboard, likeCreation, reportCreation, type Result } from './api'
import { useNickname } from './nickname'
import './community.css'

type Lang = 'en' | 'ar'
type T = (en: string, ar: string) => string

const kinds: Record<ArtifactKind, { icon: LucideIcon; en: [string, string]; ar: [string, string]; from: string; to: string }> = {
  diagram: { icon: Workflow, en: ['Diagram', 'Diagrams'], ar: ['مخطط', 'مخططات'], from: '#7cc4ff', to: '#5865f2' },
  chart: { icon: ChartColumn, en: ['Chart', 'Charts'], ar: ['رسم بياني', 'رسوم بيانية'], from: '#6ee7b7', to: '#0e9f9a' },
  scene: { icon: Box, en: ['3D model', '3D models'], ar: ['نموذج ثلاثي', 'نماذج ثلاثية'], from: '#f9a8d4', to: '#8b5cf6' },
  simulation: { icon: Atom, en: ['Simulation', 'Simulations'], ar: ['محاكاة', 'محاكاة'], from: '#fde68a', to: '#f97316' },
  mini_app: { icon: AppWindow, en: ['Mini app', 'Mini apps'], ar: ['تطبيق مصغّر', 'تطبيقات مصغّرة'], from: '#a5b4fc', to: '#d946ef' },
}

const games: Record<Game, [string, string]> = {
  pong: ['Ping Pong', 'بينغ بونغ'],
  basketball: ['Air Basketball', 'كرة السلة الهوائية'],
  bubbles: ['Bubble Pop', 'فرقعة الفقاعات'],
  hockey: ['Air Hockey', 'هوكي الهواء'],
}

function errorText(r: Extract<Result<unknown>, { ok: false }>, t: T): string {
  switch (r.code) {
    case 'network': return t('Could not reach Beyond. Check your connection.', 'تعذّر الوصول إلى Beyond. تحقّق من اتصالك.')
    case 'quota_exceeded': return t(r.message, 'وصلت إلى حدّ اليوم. حاول مجددًا غدًا.')
    case 'blocked_action': return t(r.message, 'لا يمكن مشاركة هذا لأنه قد يخالف إرشادات المجتمع.')
    case 'provider_unavailable': return t('The community hub isn’t available right now. Please try again later.', 'مركز المجتمع غير متاح الآن. حاول لاحقًا.')
    default: return t(r.message, 'حدث خطأ. حاول مجددًا.')
  }
}

function ago(iso: string, lang: Lang): string {
  const s = (Date.parse(iso) - Date.now()) / 1000
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  for (const [unit, size] of [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60]] as const) {
    if (Math.abs(s) >= size) return rtf.format(Math.round(s / size), unit)
  }
  return rtf.format(0, 'second')
}

export function Community({ lang, openArtifact }: { lang: Lang; openArtifact: (a: Artifact) => void }) {
  const t: T = (en, ar) => lang === 'ar' ? ar : en
  const [tab, setTab] = useState<'discover' | 'boards'>('discover')
  const [nickname, saveNickname] = useNickname()
  const [editing, setEditing] = useState(false)
  return (
    <section className="bc" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <header className="bc-head">
        <div className="bc-title">
          <h2>{t('Community', 'المجتمع')}</h2>
          <p>{tab === 'discover' ? t('Creations shared by people using Beyond', 'إبداعات شاركها مستخدمو Beyond') : t('Best scores from the Arcade', 'أفضل النتائج في الألعاب')}</p>
        </div>
        <button type="button" className="bc-chip bc-me" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <UserRound size={17} />
          <span dir="auto">{nickname || t('Set nickname', 'اختر اسمًا')}</span>
          <Pencil size={14} />
        </button>
        <div className="bc-tabs" role="tablist" aria-label={t('Community sections', 'أقسام المجتمع')}>
          {([['discover', Compass, t('Discover', 'اكتشف')], ['boards', Trophy, t('Leaderboards', 'المتصدّرون')]] as const).map(([id, Icon, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </div>
      </header>
      {editing && <NicknameEditor t={t} current={nickname} save={saveNickname} close={() => setEditing(false)} />}
      {tab === 'discover' ? <Discover lang={lang} t={t} openArtifact={openArtifact} /> : <Boards t={t} />}
    </section>
  )
}

function NicknameEditor({ t, current, save, close }: { t: T; current: string; save: (v: string) => boolean; close: () => void }) {
  const [value, setValue] = useState(current)
  const [invalid, setInvalid] = useState(false)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (save(value)) close()
    else setInvalid(true)
  }
  return (
    <form className="bc-panel bc-nick" onSubmit={submit} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}>
      <label>
        <span>{t('Your nickname', 'اسمك المستعار')}</span>
        <input
          autoFocus dir="auto" maxLength={24} value={value} aria-invalid={invalid}
          aria-describedby="bc-nick-help" placeholder={t('e.g. Maya', 'مثلًا: مريم')}
          onChange={e => { setValue(e.target.value); setInvalid(false) }}
        />
      </label>
      <small id="bc-nick-help" role={invalid ? 'alert' : undefined} className={invalid ? 'bc-bad' : ''}>
        {invalid
          ? t('Use 2–24 letters or numbers (spaces, _ and - are fine).', 'استخدم من 2 إلى 24 حرفًا أو رقمًا (المسافة و_ و- مسموحة).')
          : t('Shown with what you share and your scores. Saved on this device only.', 'يظهر مع ما تشاركه ونتائجك. يُحفظ على هذا الجهاز فقط.')}
      </small>
      <div className="bc-row">
        <button type="button" className="bc-btn" onClick={close}>{t('Cancel', 'إلغاء')}</button>
        <button type="submit" className="bc-btn bc-primary" disabled={!value.trim()}><Check size={17} />{t('Save', 'حفظ')}</button>
      </div>
    </form>
  )
}

type Status = 'loading' | 'more' | 'idle' | { error: string }

function Discover({ lang, t, openArtifact }: { lang: Lang; t: T; openArtifact: (a: Artifact) => void }) {
  const [kind, setKind] = useState<ArtifactKind | null>(null)
  const [items, setItems] = useState<Creation[]>([])
  const [cursor, setCursor] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [confirm, setConfirm] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const busy = useRef(new Set<string>())
  const ar = lang === 'ar'

  async function load(from: string | null, signal?: AbortSignal) {
    setStatus(from ? 'more' : 'loading')
    const r = await fetchFeed({ cursor: from, kind }, signal)
    if (signal?.aborted) return
    if (!r.ok) return setStatus({ error: errorText(r, t) })
    setItems(prev => from ? [...prev, ...r.data.items.filter(i => !prev.some(p => p.id === i.id))] : r.data.items)
    setCursor(r.data.nextCursor)
    setStatus('idle')
  }

  useEffect(() => {
    const ac = new AbortController()
    void load(null, ac.signal)
    return () => ac.abort()
  }, [kind])

  const patch = (id: string, change: Partial<Creation>) => setItems(list => list.map(c => c.id === id ? { ...c, ...change } : c))

  async function like(c: Creation) {
    if (c.liked || busy.current.has(c.id)) return
    busy.current.add(c.id)
    patch(c.id, { liked: true, likes: c.likes + 1 })
    const r = await likeCreation(c.id)
    busy.current.delete(c.id)
    if (r.ok) patch(c.id, { likes: r.data.likes, liked: r.data.liked })
    else {
      patch(c.id, { liked: false, likes: c.likes })
      setNotice(errorText(r, t))
    }
  }

  async function report(id: string) {
    setConfirm(null)
    const r = await reportCreation(id)
    if (!r.ok) return setNotice(errorText(r, t))
    setItems(list => list.filter(c => c.id !== id))
    setNotice(t('Thanks for reporting. It’s hidden for you now.', 'شكرًا على الإبلاغ. أُخفي عنك الآن.'))
  }

  return (
    <div className="bc-discover">
      <div className="bc-filters" role="group" aria-label={t('Filter by type', 'التصفية حسب النوع')}>
        <button type="button" className="bc-chip" aria-pressed={kind === null} onClick={() => setKind(null)}><Sparkles size={16} />{t('All', 'الكل')}</button>
        {(Object.keys(kinds) as ArtifactKind[]).map(k => {
          const Icon = kinds[k].icon
          return <button key={k} type="button" className="bc-chip" aria-pressed={kind === k} onClick={() => setKind(k)}><Icon size={16} />{kinds[k][lang][1]}</button>
        })}
      </div>
      <p className="bc-notice" role="status">{notice}</p>
      {typeof status === 'object' && !items.length ? (
        <div className="bc-empty">
          <CloudOff size={30} />
          <strong>{status.error}</strong>
          <button type="button" className="bc-btn" onClick={() => void load(null)}>{t('Try again', 'حاول مجددًا')}</button>
        </div>
      ) : status === 'loading' ? (
        <div className="bc-grid" aria-busy="true" aria-label={t('Loading', 'جارٍ التحميل')}>
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="bc-card bc-ghost" />)}
        </div>
      ) : !items.length ? (
        <div className="bc-empty">
          <Sparkles size={30} />
          <strong>{kind ? t(`No ${kinds[kind].en[1].toLowerCase()} shared yet`, `لا توجد ${kinds[kind].ar[1]} بعد`) : t('Nothing shared yet', 'لم يُشارَك شيء بعد')}</strong>
          <span>{t('Make a diagram, 3D model or simulation with Beyond AI and share it. It will show up here for everyone.', 'اصنع مخططًا أو نموذجًا ثلاثيًا أو محاكاة مع ذكاء Beyond وشاركه ليظهر هنا للجميع.')}</span>
        </div>
      ) : (
        <>
          <div className="bc-grid">
            {items.map(c => {
              const meta = kinds[c.kind]
              const Icon = meta.icon
              const open = () => openArtifact(c.artifact)
              return (
                <article key={c.id} className="bc-card" style={{ '--k1': meta.from, '--k2': meta.to } as CSSProperties}>
                  <button type="button" className="bc-art" onClick={open} aria-label={`${t('Open', 'افتح')} ${c.title}`}>
                    <span className="bc-orb"><Icon size={30} /></span>
                    <span className="bc-kind">{meta[lang][0]}</span>
                  </button>
                  <div className="bc-body">
                    <h3><bdi>{c.title}</bdi></h3>
                    <p><bdi>{c.nickname}</bdi><span aria-hidden="true">·</span><time dateTime={c.createdAt}>{ago(c.createdAt, lang)}</time></p>
                  </div>
                  <div className="bc-actions">
                    <button
                      type="button" className="bc-like" aria-pressed={c.liked} onClick={() => void like(c)}
                      aria-label={`${c.liked ? t('Liked', 'أعجبك') : t('Like', 'إعجاب')}, ${c.likes}`}
                    >
                      <Heart size={18} fill={c.liked ? 'currentColor' : 'none'} />
                      <span>{c.likes.toLocaleString(ar ? 'ar' : 'en')}</span>
                    </button>
                    <button type="button" className="bc-icon" aria-label={t('Report', 'إبلاغ')} title={t('Report', 'إبلاغ')} onClick={() => setConfirm(c.id)}>
                      <Flag size={17} />
                    </button>
                    <button type="button" className="bc-btn bc-primary" onClick={open}>{t('Open', 'افتح')}</button>
                  </div>
                  {confirm === c.id && (
                    <div className="bc-confirm" role="group" aria-label={t('Report this creation?', 'الإبلاغ عن هذا العمل؟')} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(null) } }}>
                      <strong>{t('Report this creation?', 'الإبلاغ عن هذا العمل؟')}</strong>
                      <span>{t('Reports are anonymous. Creations reported by several people are hidden for everyone.', 'البلاغات مجهولة. يُخفى العمل عن الجميع إذا أبلغ عنه عدة أشخاص.')}</span>
                      <div className="bc-row">
                        <button type="button" className="bc-btn" autoFocus onClick={() => setConfirm(null)}><X size={16} />{t('Cancel', 'إلغاء')}</button>
                        <button type="button" className="bc-btn bc-danger" onClick={() => void report(c.id)}><Flag size={16} />{t('Report', 'إبلاغ')}</button>
                      </div>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
          {typeof status === 'object' && <p className="bc-notice bc-bad" role="alert">{status.error}</p>}
          {cursor && (
            <button type="button" className="bc-btn bc-more" disabled={status === 'more'} onClick={() => void load(cursor)}>
              {status === 'more' ? t('Loading…', 'جارٍ التحميل…') : t('Load more', 'عرض المزيد')}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function Boards({ t }: { t: T }) {
  const [game, setGame] = useState<Game>('pong')
  const [board, setBoard] = useState<LeaderboardResponse | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const ac = new AbortController()
    setBoard(null)
    setError('')
    void fetchLeaderboard(game, ac.signal).then(r => {
      if (ac.signal.aborted) return
      if (r.ok) setBoard(r.data)
      else setError(errorText(r, t))
    })
    return () => ac.abort()
  }, [game, attempt])

  const name = t(...games[game])
  const mineListed = board?.entries.some(e => e.me)
  return (
    <div className="bc-boards">
      <div className="bc-filters" role="tablist" aria-label={t('Games', 'الألعاب')}>
        {(Object.keys(games) as Game[]).map(g => (
          <button key={g} type="button" role="tab" className="bc-chip" aria-selected={game === g} onClick={() => setGame(g)}>{t(...games[g])}</button>
        ))}
      </div>
      {error ? (
        <div className="bc-empty">
          <CloudOff size={30} />
          <strong>{error}</strong>
          <button type="button" className="bc-btn" onClick={() => setAttempt(a => a + 1)}>{t('Try again', 'حاول مجددًا')}</button>
        </div>
      ) : !board ? (
        <ol className="bc-board" aria-busy="true">{Array.from({ length: 5 }, (_, i) => <li key={i} className="bc-ghost" />)}</ol>
      ) : !board.entries.length ? (
        <div className="bc-empty">
          <Trophy size={30} />
          <strong>{t(`No ${name} scores yet`, `لا توجد نتائج في ${name} بعد`)}</strong>
          <span>{t('Play it in the Arcade and claim the top spot.', 'العبها في صالة الألعاب واحجز المركز الأول.')}</span>
        </div>
      ) : (
        <ol className="bc-board" aria-label={t(`${name} leaderboard`, `متصدّرو ${name}`)}>
          {board.entries.map((e, i) => (
            <li key={i} className={e.me ? 'bc-mine' : ''} data-rank={e.rank <= 3 ? e.rank : undefined}>
              <span className="bc-rank">{e.rank}</span>
              <span className="bc-name"><bdi>{e.nickname}</bdi></span>
              {e.me && <span className="bc-you">{t('You', 'أنت')}</span>}
              <span className="bc-score">{e.score.toLocaleString()}</span>
            </li>
          ))}
          {board.mine && !mineListed && (
            <li className="bc-mine bc-apart">
              <span className="bc-rank">{board.mine.rank}</span>
              <span className="bc-name">{t('Your best', 'أفضل نتيجة لك')}</span>
              <span className="bc-score">{board.mine.best.toLocaleString()}</span>
            </li>
          )}
        </ol>
      )}
    </div>
  )
}
