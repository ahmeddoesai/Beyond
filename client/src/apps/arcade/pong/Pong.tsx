import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { TableTennis } from 'lucide-react'
import { Fx, prefersCalm, Trail } from '../engine/fx'
import { GameFrame, useArcade, type OptionGroup, type Result } from '../engine/GameFrame'
import { axis, useControls, type Control } from '../engine/input'
import { useGameLoop } from '../engine/loop'
import { matchScore } from '../engine/score'
import { recordBest, type Difficulty } from '../engine/storage'
import { backdrop, fit, type View } from '../engine/view'
import type { GameProps } from '../types'
import { COLORS, drawCourt, type Look } from './draw'
import { BALL_R, createPong, H, predictY, RIGHT_FACE, stepPong, W, type Mode, type PongEvent, type PongState, type Side } from './logic'

const KEYS: Record<Side, [string[], string[]]> = { left: [['w'], ['s']], right: [['ArrowUp'], ['ArrowDown']] }

export default function Pong({ lang, onExit }: GameProps) {
  const t = (en: string, ar: string) => lang === 'ar' ? ar : en
  const { prefs, update, phase, setPhase, sfx } = useArcade()
  const [mode, setMode] = useState<Mode>('solo')
  const [score, setScore] = useState<Record<Side, number>>({ left: 0, right: 0 })
  const [result, setResult] = useState<Result | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const input = useControls(canvasRef, rootRef)
  // While the menu is up the computer plays itself behind the glass.
  const match = useRef<PongState>(createPong('solo', 'hard'))
  const fx = useRef(new Fx())
  const trail = useRef(new Trail(18))
  const look = useRef<Look>({ flash: { left: 0, right: 0 }, wash: { color: '#fff', amount: 0 }, marks: { left: null, right: null } })
  const view = useRef<View>({ ox: 0, oy: 0, scale: 1 })
  const keyed = useRef<Record<Side, boolean>>({ left: false, right: false })
  const ending = useRef(-1)

  useEffect(() => { fx.current.reduced = prefersCalm(rootRef.current) }, [phase])

  function start() {
    match.current = createPong(mode, prefs.difficulty)
    fx.current.clear()
    trail.current.clear()
    ending.current = -1
    setScore({ left: 0, right: 0 })
    setResult(null)
    setPhase('play')
    sfx.play('start')
  }

  function finish() {
    const s = match.current
    const rally = { label: t('Longest rally', 'أطول تبادل'), value: String(s.longest) }
    if (s.mode === 'duo') {
      setResult({
        headline: s.winner === 'left' ? t('Left player wins!', 'فاز اللاعب الأيسر!') : t('Right player wins!', 'فاز اللاعب الأيمن!'),
        tone: 'win', final: `${s.score.left} – ${s.score.right}`, stats: [rally], isNew: false,
      })
    } else {
      const won = s.winner === 'right'
      const points = matchScore({ points: s.score.right, against: s.score.left, hits: s.hits.right, won, difficulty: s.difficulty })
      const best = recordBest('pong', points)
      setResult({
        headline: won ? t('You win!', 'لقد فزت!') : t('The computer wins', 'فاز الكمبيوتر'),
        tone: won ? 'win' : 'lose', final: `${s.score.left} – ${s.score.right}`, isNew: best.isNew,
        stats: [
          { label: t('Score', 'النقاط'), value: points.toLocaleString('en') },
          { label: t('Best', 'الأفضل'), value: best.best.toLocaleString('en') },
          rally,
        ],
      })
    }
    setPhase('over')
  }

  function react(e: PongEvent) {
    const f = fx.current, s = match.current
    if (e.type === 'hit') {
      const color = COLORS[e.side][0]
      f.spark(e.x, e.y, color, 18, 260 + e.speed * 0.3)
      f.ring(e.x, e.y, color, 34)
      f.shake(Math.min(6, e.speed / 260))
      look.current.flash[e.side] = 1
      sfx.play('hit', 0.8 + Math.min(1, e.speed / 1500) * 0.7)
    } else if (e.type === 'wall') {
      f.spark(e.x, e.y, '#ffffff', 7, 200, 0.35)
      sfx.play('wall')
    } else if (e.type === 'point') {
      const color = COLORS[e.side][0], x = e.side === 'left' ? W : 0
      f.spark(x, s.ball.y, color, 46, 620, 0.9)
      f.ring(x, H / 2, color, 140, 0.7)
      f.shake(11)
      look.current.wash = { color, amount: 1 }
      trail.current.clear()
      setScore({ ...s.score })
      sfx.play(s.mode === 'solo' && e.side === 'left' ? 'concede' : 'score')
    } else {
      for (const [color] of Object.values(COLORS)) f.spark(W / 2, H / 2, color, 60, 900, 1.2)
      f.spark(W / 2, H / 2, '#ffffff', 30, 700, 1)
      ending.current = 1.1
      sfx.play(s.mode === 'solo' && e.side === 'left' ? 'lose' : 'win')
    }
  }

  /** Hands, pointers and keys set where each human paddle should go. */
  function steer(s: PongState, controls: Control[]) {
    const toY = (c: Control) => (c.y - view.current.oy) / view.current.scale
    const marks = look.current.marks
    marks.left = marks.right = null
    if (s.mode === 'solo') {
      const hand = controls.find(c => c.hand === 'right') ?? controls.find(c => c.hand === 'left')
      const pointer = controls.find(c => !c.hand)
      if (hand) s.right.target = marks.right = toY(hand)
      else if (pointer) s.right.target = toY(pointer)
    } else {
      // Two hands: the one further left steers the left paddle, so two people can each raise
      // whichever hand they like. One hand: by which hand it is. Pointers: by court half.
      const hands = controls.filter(c => c.hand)
      const leftmost = hands.length === 2 ? (hands[0].x < hands[1].x ? hands[0] : hands[1]) : null
      for (const c of controls) {
        const side: Side = leftmost && c.hand ? (c === leftmost ? 'left' : 'right')
          : c.hand ?? ((c.x - view.current.ox) / view.current.scale < W / 2 ? 'left' : 'right')
        s[side].target = toY(c)
        if (c.hand) marks[side] = s[side].target
      }
    }
    for (const side of ['left', 'right'] as const) {
      if (s.mode === 'solo' && side === 'left') continue
      const [up, down] = s.mode === 'solo' ? [['ArrowUp', 'w'], ['ArrowDown', 's']] : KEYS[side]
      const k = axis(input.keys, up, down)
      if (k) s[side].target = s[side].y + k * 60
      else if (keyed.current[side]) s[side].target = s[side].y
      keyed.current[side] = k !== 0
    }
  }

  useGameLoop(canvasRef, phase === 'play' || phase === 'menu', {
    step(dt) {
      const s = match.current
      if (phase === 'menu') {
        s.right.target = s.ball.vx > 0 ? predictY(s.ball, RIGHT_FACE - BALL_R) + Math.sin(s.ball.y) * 40 : H / 2
        stepPong(s, dt)
        if (s.winner) match.current = createPong('solo', 'hard')
      } else {
        steer(s, input.read())
        for (const e of stepPong(s, dt)) react(e)
        if (ending.current > 0 && (ending.current -= dt) <= 0) finish()
      }
      if (s.serve <= 0) trail.current.push(s.ball.x, s.ball.y)
    },
    draw(ctx, w, h, dt) {
      const l = look.current, decay = Math.exp(-6 * dt)
      fx.current.update(dt)
      l.flash.left *= decay; l.flash.right *= decay; l.wash.amount *= Math.exp(-3 * dt)
      backdrop(ctx, w, h, COLORS.left[1], COLORS.right[1])
      view.current = fit(w, h, W, H, Math.min(28, Math.max(10, Math.min(w, h) * 0.04)))
      drawCourt(ctx, match.current, view.current, l, fx.current, trail.current, performance.now() / 1000)
    },
    hidden() { if (phase === 'play') setPhase('paused') },
  })

  const solo = mode === 'solo'
  const options: OptionGroup[] = [{
    en: 'Mode', ar: 'الوضع', value: mode, onChange: v => setMode(v === 'duo' ? 'duo' : 'solo'),
    choices: [{ value: 'solo', en: 'Vs computer', ar: 'ضد الكمبيوتر' }, { value: 'duo', en: 'Two players', ar: 'لاعبان' }],
  }]
  if (solo) options.push({
    en: 'Difficulty', ar: 'الصعوبة', value: prefs.difficulty, onChange: v => update({ difficulty: v as Difficulty }),
    choices: [{ value: 'easy', en: 'Easy', ar: 'سهل' }, { value: 'normal', en: 'Normal', ar: 'عادي' }, { value: 'hard', en: 'Hard', ar: 'صعب' }],
  })
  const playing = match.current.mode
  const names: Record<Side, string> = playing === 'solo' && phase !== 'menu'
    ? { left: t('CPU', 'الكمبيوتر'), right: t('You', 'أنت') }
    : { left: t('Left', 'اليسار'), right: t('Right', 'اليمين') }

  return (
    <GameFrame
      lang={lang} title={t('Ping Pong', 'بينغ بونغ')} icon={TableTennis} colors={['#62f3ff', '#ff73d8']} phase={phase}
      rootRef={rootRef} canvasRef={canvasRef} options={options} result={result}
      howTo={solo
        ? t('Hold up a hand and move it up and down: the pink paddle on the right follows. No camera? Use the mouse or ↑ ↓.',
          'ارفع يدك وحرّكها للأعلى والأسفل: يتبعها المضرب الوردي على اليمين. لا كاميرا؟ استخدم الفأرة أو ↑ ↓.')
        : t('Left hand moves the left paddle, right hand the right one. Two people? Touch your half, or use W S and ↑ ↓.',
          'اليد اليسرى تحرّك المضرب الأيسر واليمنى تحرّك الأيمن. شخصان؟ المس نصفك أو استخدم W S و ↑ ↓.')}
      scoreboard={phase === 'menu' ? <span className="arc-title-small">{t('First to 7', 'أول من يصل إلى 7')}</span> : (['left', 'right'] as const).map(side => (
        <span key={side} className="arc-team" data-side={side} style={{ '--team': COLORS[side][0] } as CSSProperties}>
          <span>{names[side]}</span><b>{score[side]}</b>
        </span>
      ))}
      muted={prefs.muted} onMute={() => update({ muted: !prefs.muted })}
      onStart={start} onPause={() => setPhase('paused')} onResume={() => setPhase('play')}
      onMenu={() => { match.current = createPong('solo', 'hard'); setPhase('menu') }} onExit={onExit}
    />
  )
}
