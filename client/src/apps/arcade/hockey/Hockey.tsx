import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { IceHockey } from 'lucide-react'
import { Fx, prefersCalm, Trail } from '../engine/fx'
import { GameFrame, useArcade, type OptionGroup, type Result } from '../engine/GameFrame'
import { axis, useControls } from '../engine/input'
import { useGameLoop } from '../engine/loop'
import { matchScore } from '../engine/score'
import { recordBest, type Difficulty } from '../engine/storage'
import { backdrop } from '../engine/view'
import type { GameProps } from '../types'
import { COLORS, drawTable, tableView, toTable, type Look, type TableView } from './draw'
import { createHockey, halfOf, MALLET_R, stepHockey, TL, TW, type HockeyEvent, type HockeyState, type Who } from './logic'

function demo() {
  const s = createHockey('hard')
  s.puck.y = TL * 0.3
  return s
}

export default function Hockey({ lang, onExit }: GameProps) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const { prefs, update, phase, setPhase, sfx } = useArcade()
  const [score, setScore] = useState<Record<Who, number>>({ you: 0, cpu: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const input = useControls(canvasRef, rootRef)
  const match = useRef<HockeyState>(demo())
  const fx = useRef(new Fx())
  const trail = useRef(new Trail(16))
  const look = useRef<Look>({ flash: { you: 0, cpu: 0 }, wash: { color: '#fff', amount: 0 }, banner: { text: '', color: '#fff', time: 0 }, mark: null })
  const view = useRef<TableView>({ ox: 0, oy: 0, scale: 1, turned: false })
  const keyed = useRef(false)
  const ending = useRef(-1)

  useEffect(() => { fx.current.reduced = prefersCalm(rootRef.current) }, [phase])

  function start() {
    match.current = createHockey(prefs.difficulty)
    fx.current.clear()
    trail.current.clear()
    look.current.banner.time = 0
    ending.current = -1
    setScore({ you: 0, cpu: 0 })
    setResult(null)
    setPhase('play')
    sfx.play('start')
  }

  function finish() {
    const s = match.current, won = s.winner === 'you'
    const points = matchScore({ points: s.score.you, against: s.score.cpu, hits: s.hits.you, won, difficulty: s.difficulty })
    const best = recordBest('hockey', points)
    setResult({
      headline: won ? t('You win!', 'لقد فزت!') : t('The computer wins', 'فاز الكمبيوتر'),
      tone: won ? 'win' : 'lose', final: `${s.score.cpu} – ${s.score.you}`, isNew: best.isNew,
      stats: [
        { label: t('Score', 'النقاط'), value: points.toLocaleString('en') },
        { label: t('Best', 'الأفضل'), value: best.best.toLocaleString('en') },
        { label: t('Hits', 'الضربات'), value: String(s.hits.you) },
      ],
    })
    setPhase('over')
  }

  function react(e: HockeyEvent) {
    const f = fx.current, s = match.current, l = look.current
    if (e.type === 'hit') {
      const color = COLORS[e.who][0], power = Math.min(1, e.power / 2500)
      f.spark(e.x, e.y, color, 8 + 18 * power, 200 + 500 * power)
      f.ring(e.x, e.y, color, 30 + 30 * power)
      f.shake(2 + 5 * power)
      l.flash[e.who] = 1
      sfx.play('hit', 0.75 + 0.6 * power)
    } else if (e.type === 'wall') {
      f.spark(e.x, e.y, '#bdf4ff', 3 + Math.min(10, e.power / 150), 220, 0.4)
      if (e.power > 400) sfx.play('wall', 0.8 + Math.min(0.6, e.power / 3000))
    } else if (e.type === 'goal') {
      const color = COLORS[e.who][0], y = e.who === 'you' ? 0 : TL
      f.spark(e.x, y, color, 60, 700, 1)
      f.ring(e.x, y, color, 150, 0.8)
      f.shake(12)
      l.wash = { color, amount: 1 }
      l.banner = { text: e.who === 'you' ? t('Goal!', 'هدف!') : t('CPU scores', 'الكمبيوتر يسجّل'), color, time: 1 }
      trail.current.clear()
      setScore({ ...s.score })
      sfx.play(e.who === 'you' ? 'score' : 'concede')
    } else {
      for (const [color] of Object.values(COLORS)) f.spark(TW / 2, TL / 2, color, 70, 900, 1.3)
      ending.current = 1.2
      sfx.play(e.who === 'you' ? 'win' : 'lose')
    }
  }

  function steer(s: HockeyState) {
    const controls = input.read()
    const pick = controls.find(c => c.hand === 'right') ?? controls.find(c => c.hand === 'left') ?? controls.find(c => !c.hand)
    const l = look.current
    if (pick) {
      const p = toTable(view.current, pick.x, pick.y)
      s.you.tx = p.x; s.you.ty = p.y
      const [top] = halfOf('you')
      l.mark = pick.hand && p.y < top - MALLET_R ? p : null
    }
    // Arrow keys / WASD move across the screen, whichever way the table is turned.
    let kx = axis(input.keys, ['ArrowLeft', 'a'], ['ArrowRight', 'd']), ky = axis(input.keys, ['ArrowUp', 'w'], ['ArrowDown', 's'])
    if (view.current.turned) [kx, ky] = [-ky, kx]
    if (kx || ky) { s.you.tx = s.you.x + kx * 60; s.you.ty = s.you.y + ky * 60 }
    else if (keyed.current) { s.you.tx = s.you.x; s.you.ty = s.you.y }
    keyed.current = kx !== 0 || ky !== 0
  }

  useGameLoop(canvasRef, phase === 'play' || phase === 'menu', {
    step(dt) {
      const s = match.current
      if (phase === 'menu') {
        // Attract mode behind the menu: a simple bot strikes the puck whenever it's on your side.
        const p = s.puck
        const strike = p.y > TL / 2 - 30 && s.you.y > p.y
        s.you.tx = strike ? p.x + (p.x - TW / 2) * 0.2 : TW / 2 + (p.x - TW / 2) * 0.5
        s.you.ty = strike ? p.y - 50 : TL - 120
        stepHockey(s, dt)
        if (s.winner || s.score.cpu + s.score.you > 0) match.current = demo()
      } else {
        steer(s)
        for (const e of stepHockey(s, dt)) react(e)
        if (ending.current > 0 && (ending.current -= dt) <= 0) finish()
      }
      if (s.serve <= 0) trail.current.push(s.puck.x, s.puck.y)
    },
    draw(ctx, w, h, dt) {
      const l = look.current, decay = Math.exp(-6 * dt)
      fx.current.update(dt)
      l.flash.you *= decay; l.flash.cpu *= decay
      l.wash.amount *= Math.exp(-3 * dt)
      l.banner.time = Math.max(0, l.banner.time - dt)
      backdrop(ctx, w, h, COLORS.cpu[1], COLORS.you[1])
      view.current = tableView(w, h)
      drawTable(ctx, match.current, view.current, l, fx.current, trail.current, w, h)
    },
    hidden() { if (phase === 'play') setPhase('paused') },
  })

  const options: OptionGroup[] = [{
    en: 'Difficulty', ar: 'الصعوبة', value: prefs.difficulty, onChange: v => update({ difficulty: v as Difficulty }),
    choices: [{ value: 'easy', en: 'Easy', ar: 'سهل' }, { value: 'normal', en: 'Normal', ar: 'عادي' }, { value: 'hard', en: 'Hard', ar: 'صعب' }],
  }]
  const names: Record<Who, string> = { cpu: t('CPU', 'الكمبيوتر'), you: t('You', 'أنت') }

  return (
    <GameFrame
      lang={lang} title={t('Air Hockey', 'هوكي الهواء')} icon={IceHockey} colors={[COLORS.you[0], COLORS.cpu[1]]} phase={phase}
      rootRef={rootRef} canvasRef={canvasRef} options={options} result={result}
      howTo={t('Your blue mallet follows your hand around your half. Strike the puck into the far goal. No camera? Use the mouse or the arrow keys.',
        'مضربك الأزرق يتبع يدك في نصفك من الطاولة. اضرب القرص نحو المرمى المقابل. لا كاميرا؟ استخدم الفأرة أو الأسهم.')}
      scoreboard={phase === 'menu' ? <span className="arc-title-small">{t('First to 7', 'أول من يصل إلى 7')}</span> : (['cpu', 'you'] as const).map(who => (
        <span key={who} className="arc-team" data-side={who === 'cpu' ? 'left' : 'right'} style={{ '--team': COLORS[who][0] } as CSSProperties}>
          <span>{names[who]}</span><b>{score[who]}</b>
        </span>
      ))}
      muted={prefs.muted} onMute={() => update({ muted: !prefs.muted })}
      onStart={start} onPause={() => setPhase('paused')} onResume={() => setPhase('play')}
      onMenu={() => { match.current = demo(); setPhase('menu') }} onExit={onExit}
    />
  )
}
