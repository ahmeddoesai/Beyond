import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import {
  Circle, Download, Eraser, Hand, Highlighter, ImageDown, MoveUpRight, Palette, PenLine, Redo2, Slash, Square, Trash2, Undo2,
  type LucideIcon,
} from 'lucide-react'
import { begin, push, redo, replace, undo } from './history'
import { colorOf, drawRing, drawStroke, drawTip } from './render'
import { decode, encode, STORAGE_KEY } from './storage'
import {
  COLORS, MAX_POINTS, SIZES, bounds, eraserRadius, extent, hits, isShape, round, simplify, sweep, widthOf, type Kind, type Stroke, type Tool,
} from './strokes'
import './whiteboard.css'

/** The subset of the shell's handsStore this app reads; pass `handsStore` itself. */
export interface HandPoint { side: 'left' | 'right'; x: number; y: number; pinch: number; pressed: boolean }
export interface HandsSource {
  get(): { hands: readonly HandPoint[] }
  subscribe(listener: () => void): () => void
}

export interface WhiteboardProps {
  lang: 'en' | 'ar'
  /** Live hand positions for the air-drawing brush preview. Drawing itself arrives as pointer events. */
  hands?: HandsSource
}

type Ink = { type: 'ink'; stroke: { kind: Kind; color: number; size: number; left: boolean; points: number[] }; hand: boolean }
type Erase = { type: 'erase'; erased: Set<Stroke>; x: number; y: number; r: number }
type Menu = 'style' | 'export' | 'clear' | null
type Side = 'left' | 'right'

const LEFT_POINTER = 70002
const FALLBACK_ACCENT = '#90f7e1'
const TOOLS: readonly { tool: Tool; icon: LucideIcon; en: string; ar: string; key: string }[] = [
  { tool: 'pen', icon: PenLine, en: 'Pen', ar: 'قلم', key: 'P' },
  { tool: 'highlighter', icon: Highlighter, en: 'Highlighter', ar: 'قلم تمييز', key: 'H' },
  { tool: 'eraser', icon: Eraser, en: 'Eraser', ar: 'ممحاة', key: 'E' },
  { tool: 'line', icon: Slash, en: 'Line', ar: 'خط', key: 'L' },
  { tool: 'rect', icon: Square, en: 'Rectangle', ar: 'مستطيل', key: 'R' },
  { tool: 'ellipse', icon: Circle, en: 'Ellipse', ar: 'شكل بيضاوي', key: 'O' },
  { tool: 'arrow', icon: MoveUpRight, en: 'Arrow', ar: 'سهم', key: 'A' },
]
const COLOR_NAMES: readonly [string, string][] = [
  ['Accent', 'لون التمييز'], ['White', 'أبيض'], ['Coral', 'مرجاني'], ['Amber', 'كهرماني'],
  ['Green', 'أخضر'], ['Sky blue', 'أزرق سماوي'], ['Violet', 'بنفسجي'], ['Pink', 'وردي'],
]
const SIZE_NAMES: readonly [string, string][] = [['Thin', 'رفيع'], ['Medium', 'متوسط'], ['Bold', 'عريض']]

function load(): readonly Stroke[] {
  try {
    return decode(localStorage.getItem(STORAGE_KEY))
  } catch {
    return [] // Storage can be blocked (private mode); start with a blank board.
  }
}

const cssColor = (index: number) => (COLORS[index] === 'accent' ? 'var(--accent)' : COLORS[index])

export function Whiteboard({ lang, hands }: WhiteboardProps) {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => (ar ? arabic : en)
  const [history, setHistory] = useState(() => begin(load()))
  const [tool, setTool] = useState<Tool>('pen')
  const [color, setColor] = useState(0)
  const [size, setSize] = useState(1)
  const [menu, setMenu] = useState<Menu>(null)
  const [drawing, setDrawing] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rootRef = useRef<HTMLElement>(null)
  const anchorRef = useRef<HTMLSpanElement>(null)
  const live = useRef(new Map<number, Ink | Erase>())
  const loaded = useRef(true)
  const uid = useId()
  // Everything the frame loop reads lives here, so rAF callbacks never see stale React state.
  const view = useRef({
    strokes: history.present, tool, color, size, hands,
    w: 0, h: 0, dpr: 1, accent: '', dirty: true, frame: 0, last: 0, probe: null as boolean | null,
    cache: null as HTMLCanvasElement | null,
    hover: null as { x: number; y: number } | null,
    tips: new Map<Side, { x: number; y: number; alpha: number }>(),
  })
  const strokes = history.present

  useLayoutEffect(() => {
    const v = view.current
    if (v.strokes !== strokes) v.dirty = true
    Object.assign(v, { strokes, tool, color, size, hands })
    request()
  })

  function request() {
    const v = view.current
    if (!v.frame) v.frame = requestAnimationFrame(paint)
  }

  function rebuild(canvas: HTMLCanvasElement) {
    const v = view.current
    const cache = v.cache ??= document.createElement('canvas')
    if (cache.width !== canvas.width || cache.height !== canvas.height) {
      cache.width = canvas.width
      cache.height = canvas.height
    }
    const ctx = cache.getContext('2d')
    if (!ctx) return
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, cache.width, cache.height)
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0)
    const erased = new Set<Stroke>()
    for (const item of live.current.values()) if (item.type === 'erase') item.erased.forEach(s => erased.add(s))
    for (const stroke of v.strokes) {
      if (erased.has(stroke)) continue
      const b = bounds(stroke)
      if (b.maxX >= 0 && b.maxY >= 0 && b.minX <= v.w && b.minY <= v.h) drawStroke(ctx, stroke, v.accent)
    }
    v.dirty = false
  }

  function paint(now: number) {
    const v = view.current
    v.frame = 0
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !v.w) return
    const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim() || FALLBACK_ACCENT
    if (accent !== v.accent) { v.accent = accent; v.dirty = true }
    if (v.dirty) rebuild(canvas)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    if (v.cache) ctx.drawImage(v.cache, 0, 0)
    ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0)
    for (const item of live.current.values()) {
      if (item.type === 'ink') drawStroke(ctx, item.stroke, accent)
      else drawRing(ctx, item.x, item.y, item.r)
    }
    if (v.hover && v.tool === 'eraser') drawRing(ctx, v.hover.x, v.hover.y, eraserRadius(v.size))
    if (airTips(ctx, canvas, now)) request()
  }

  // Screen to canvas coordinates. The shell tilts side windows in 3D; a dispatched event's offsetX is the browser's
  // exact inverse of every transform up the tree, so probe with one where the engine computes it (checked once at the
  // centre), else fall back to the bounding box.
  function local(canvas: HTMLCanvasElement, x: number, y: number): [number, number] {
    const v = view.current
    const probe = (cx: number, cy: number): [number, number] => {
      const event = new MouseEvent('wb-probe', { clientX: cx, clientY: cy })
      canvas.dispatchEvent(event)
      return [event.offsetX, event.offsetY]
    }
    const rect = canvas.getBoundingClientRect()
    if (v.probe === null && v.w > 20 && v.h > 20) {
      const [px, py] = probe(rect.left + rect.width / 2, rect.top + rect.height / 2)
      v.probe = Math.abs(px - v.w / 2) < v.w * 0.2 && Math.abs(py - v.h / 2) < v.h * 0.2
    }
    if (v.probe) return probe(x, y)
    return [(x - rect.left) * (rect.width ? v.w / rect.width : 1), (y - rect.top) * (rect.height ? v.h / rect.height : 1)]
  }

  // Eases a glowing brush tip toward each tracked hand over the canvas. True while there is more to animate.
  function airTips(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, now: number) {
    const v = view.current
    const tracked = v.hands?.get().hands ?? []
    const dt = v.last ? Math.min(100, now - v.last) : 16
    const k = 1 - Math.exp(-dt / 32)
    const eraser = v.tool === 'eraser'
    const kind: Kind = v.tool === 'eraser' ? 'pen' : v.tool
    const radius = eraser ? eraserRadius(v.size) : Math.max(3, widthOf(kind, v.size) / 2)
    for (const side of ['right', 'left'] as const) {
      const hand = tracked.find(h => h.side === side)
      const over = !!hand && document.elementFromPoint(hand.x, hand.y) === canvas
      let tip = v.tips.get(side)
      if (hand && over) {
        const [x, y] = local(canvas, hand.x, hand.y)
        if (!tip) v.tips.set(side, tip = { x, y, alpha: 0 })
        tip.x += (x - tip.x) * Math.min(1, k * 1.6)
        tip.y += (y - tip.y) * Math.min(1, k * 1.6)
      }
      if (!tip) continue
      tip.alpha += ((over ? 1 : 0) - tip.alpha) * k
      if (!over && tip.alpha < 0.03) { v.tips.delete(side); continue }
      drawTip(ctx, tip.x, tip.y, {
        color: colorOf(v.color, v.accent), radius, pinch: hand?.pinch ?? 0, pressed: !!hand?.pressed,
        left: side === 'left', eraser, alpha: tip.alpha,
      })
    }
    v.last = tracked.length || v.tips.size ? now : 0
    return tracked.length > 0 || v.tips.size > 0
  }

  // Resize the backing store with the window, keeping strokes as vectors and redrawing them crisply.
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return
      const v = view.current
      const { width, height } = entry.contentRect
      v.w = width
      v.h = height
      v.dpr = Math.min(3, devicePixelRatio || 1)
      canvas.width = Math.max(1, Math.round(width * v.dpr))
      canvas.height = Math.max(1, Math.round(height * v.dpr))
      v.dirty = true
      paint(performance.now()) // Resizing clears the canvas; repaint before the browser shows it.
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(view.current.frame)
      view.current.frame = 0
    }
  }, [])

  useEffect(() => {
    if (!hands) return
    const wake = () => { if (hands.get().hands.length) request() }
    wake()
    return hands.subscribe(wake)
  }, [hands])

  // Persist after every change, trimming the oldest strokes if the board outgrows its storage budget.
  useEffect(() => {
    if (loaded.current) { loaded.current = false; return } // Nothing to save yet; leaves unreadable records alone.
    const { json, dropped } = encode(strokes)
    if (dropped) {
      setHistory(h => (h.present === strokes ? replace(h, strokes.slice(dropped)) : h))
      setNotice(t('The board was full, so the oldest strokes were tidied away.', 'امتلأت السبورة، فأُزيلت أقدم الخطوط لإفساح المجال.'))
      return
    }
    try {
      localStorage.setItem(STORAGE_KEY, json)
    } catch {
      setNotice(t('Couldn’t save on this device — your drawing stays while this window is open.', 'تعذّر الحفظ على هذا الجهاز — سيبقى رسمك ما دامت النافذة مفتوحة.'))
    }
  }, [strokes])

  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(null), 4800)
    return () => clearTimeout(id)
  }, [notice])

  useEffect(() => {
    if (!menu) return
    // The canvas closes menus itself, so that tap doesn't also draw.
    const close = (e: Event) => {
      if (e.target === canvasRef.current || (e.target instanceof Node && anchorRef.current?.contains(e.target))) return
      setMenu(null)
    }
    document.addEventListener('pointerdown', close, true)
    return () => document.removeEventListener('pointerdown', close, true)
  }, [menu])

  const commit = (change: (strokes: readonly Stroke[]) => readonly Stroke[]) => setHistory(h => push(h, change(h.present)))

  function erase(item: Erase, x: number, y: number) {
    let changed = false
    for (let i = 0, path = sweep(item.x, item.y, x, y, item.r / 2); i < path.length; i += 2) {
      for (const stroke of view.current.strokes) {
        if (!item.erased.has(stroke) && hits(stroke, path[i]!, path[i + 1]!, item.r)) {
          item.erased.add(stroke)
          changed = true
        }
      }
    }
    item.x = x
    item.y = y
    if (changed) view.current.dirty = true
  }

  // Trusted events carry exact offsets; the shell's synthetic hand events go through `local`.
  const point = (e: globalThis.PointerEvent): [number, number] =>
    e.isTrusted || !canvasRef.current ? [e.offsetX, e.offsetY] : local(canvasRef.current, e.clientX, e.clientY)

  function down(e: PointerEvent<HTMLCanvasElement>) {
    const native = e.nativeEvent
    if ((e.pointerType === 'mouse' && e.button !== 0) || live.current.has(e.pointerId)) return
    if (menu) { setMenu(null); return } // A tap outside an open menu closes it rather than drawing a stray mark.
    const canvas = e.currentTarget
    // Synthetic hand events can't capture the pointer (the shell keeps sending them to the canvas anyway) and
    // don't focus it, which keyboard undo needs.
    if (native.isTrusted) canvas.setPointerCapture(e.pointerId)
    else canvas.focus({ preventScroll: true, focusVisible: false })
    const [x, y] = point(native)
    const hand = !native.isTrusted || native.pointerType === 'hand'
    if (tool === 'eraser') {
      const item: Erase = { type: 'erase', erased: new Set(), x, y, r: eraserRadius(size) }
      live.current.set(e.pointerId, item)
      erase(item, x, y)
    } else {
      const points = isShape(tool) ? [x, y, x, y] : [x, y]
      live.current.set(e.pointerId, { type: 'ink', hand, stroke: { kind: tool, color, size, left: e.pointerId === LEFT_POINTER, points } })
    }
    view.current.hover = null
    setDrawing(live.current.size)
    request()
  }

  function move(e: PointerEvent<HTMLCanvasElement>) {
    const native = e.nativeEvent
    const item = live.current.get(e.pointerId)
    if (!item) {
      if (native.isTrusted) {
        view.current.hover = { x: native.offsetX, y: native.offsetY }
        if (view.current.tool === 'eraser') request()
      }
      return
    }
    const coalesced = native.isTrusted && typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
    const points = (coalesced.length ? coalesced : [native]).map(point)
    if (item.type === 'erase') {
      for (const [x, y] of points) erase(item, x, y)
    } else {
      const p = item.stroke.points
      if (isShape(item.stroke.kind)) {
        [p[2], p[3]] = points.at(-1)!
      } else {
        const gap = item.hand ? 2 : 0.8
        for (const [x, y] of points) {
          if (p.length >= MAX_POINTS * 2) break
          if (Math.hypot(x - p[p.length - 2]!, y - p[p.length - 1]!) >= gap) p.push(x, y)
        }
      }
    }
    request()
  }

  function up(e: PointerEvent<HTMLCanvasElement>) {
    const item = live.current.get(e.pointerId)
    if (!item) return
    live.current.delete(e.pointerId)
    if (item.type === 'erase') {
      if (item.erased.size) commit(all => all.filter(s => !item.erased.has(s)))
      view.current.dirty = true
    } else {
      const s = item.stroke
      const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = s.points
      // Lost tracking (pointercancel) keeps the ink: half a stroke beats losing it.
      if (!isShape(s.kind)) commit(all => [...all, { ...s, points: simplify(s.points) }])
      else if (Math.hypot(x1 - x0, y1 - y0) >= 3) commit(all => [...all, { ...s, points: s.points.map(round) }])
    }
    setDrawing(live.current.size)
    request()
  }

  function leave(e: PointerEvent<HTMLCanvasElement>) {
    if (live.current.has(e.pointerId) || !view.current.hover) return
    view.current.hover = null
    request()
  }

  function exportPng(transparent: boolean) {
    setMenu(null)
    const v = view.current
    const box = extent(v.strokes)
    if (!box) return
    const pad = 40
    const w = box.maxX - box.minX + pad * 2, h = box.maxY - box.minY + pad * 2
    const scale = Math.min(2, 8192 / w, 8192 / h, Math.sqrt(40e6 / (w * h)))
    const out = document.createElement('canvas')
    out.width = Math.ceil(w * scale)
    out.height = Math.ceil(h * scale)
    const ctx = out.getContext('2d')
    if (!ctx) return
    if (!transparent) {
      const bg = ctx.createLinearGradient(0, 0, 0, out.height)
      bg.addColorStop(0, '#141821')
      bg.addColorStop(1, '#0a0c11')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, out.width, out.height)
    }
    ctx.setTransform(scale, 0, 0, scale, (pad - box.minX) * scale, (pad - box.minY) * scale)
    for (const stroke of v.strokes) drawStroke(ctx, stroke, v.accent || FALLBACK_ACCENT)
    out.toBlob(blob => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `beyond-whiteboard-${new Date().toISOString().slice(0, 10)}.png`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
      setNotice(t('Image exported.', 'تم تصدير الصورة.'))
    }, 'image/png')
  }

  function key(e: KeyboardEvent<HTMLElement>) {
    const mod = e.ctrlKey || e.metaKey
    if (mod && e.code === 'KeyZ') setHistory(h => (e.shiftKey ? redo(h) : undo(h)))
    else if (mod && e.code === 'KeyY') setHistory(redo)
    else if (e.key === 'Escape' && menu) {
      rootRef.current?.querySelector<HTMLButtonElement>(`[aria-controls="${uid}-${menu}"]`)?.focus()
      setMenu(null)
    } else {
      const shortcut = !mod && !e.altKey && TOOLS.find(item => e.code === `Key${item.key}`)
      if (!shortcut) return
      setTool(shortcut.tool)
    }
    e.preventDefault()
    e.stopPropagation()
  }

  const toggle = (next: Exclude<Menu, null>) => setMenu(menu === next ? null : next)
  const empty = !strokes.length && !drawing
  const swatches = COLORS.map((_, i) => (
    <button
      key={i} type="button" className="wb-btn wb-swatch" aria-pressed={color === i}
      aria-label={t(COLOR_NAMES[i]![0], COLOR_NAMES[i]![1])} title={t(COLOR_NAMES[i]![0], COLOR_NAMES[i]![1])}
      style={{ '--c': cssColor(i) } as CSSProperties} onClick={() => { setColor(i); if (tool === 'eraser') setTool('pen') }}
    />
  ))
  const sizes = SIZES.map(i => (
    <button
      key={i} type="button" className="wb-btn wb-size" aria-pressed={size === i} data-size={i}
      aria-label={t(SIZE_NAMES[i]![0], SIZE_NAMES[i]![1])} title={t(SIZE_NAMES[i]![0], SIZE_NAMES[i]![1])}
      style={{ '--c': cssColor(color) } as CSSProperties} onClick={() => setSize(i)}
    />
  ))
  const anchor = (name: Exclude<Menu, null>) => (menu === name ? anchorRef : undefined)

  return (
    <section ref={rootRef} className="wb" dir={ar ? 'rtl' : 'ltr'} onKeyDown={key} aria-label={t('Whiteboard', 'السبورة')}>
      <canvas
        ref={canvasRef} className="wb-canvas" data-hand-pointer="" data-tool={tool} tabIndex={0} role="img"
        aria-label={t(`Drawing board, ${strokes.length} ${strokes.length === 1 ? 'stroke' : 'strokes'}`, `لوحة الرسم، عدد الخطوط: ${strokes.length}`)}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={leave}
      />
      {empty && (
        <div className="wb-hint">
          <span className="wb-hint-orb"><Hand size={26} aria-hidden="true" /></span>
          <p>{t('Pinch and move to draw in the air — or use your mouse.', 'اضمم إصبعيك وحرّك يدك لترسم في الهواء — أو استخدم الفأرة.')}</p>
        </div>
      )}
      <div className="wb-bar" role="toolbar" aria-label={t('Whiteboard tools', 'أدوات السبورة')}>
        <div className="wb-pill" role="group" aria-label={t('Tools', 'الأدوات')}>
          {TOOLS.map(({ tool: id, icon: Icon, en, ar: arabic, key: letter }) => (
            <button
              key={id} type="button" className="wb-btn" aria-pressed={tool === id} aria-keyshortcuts={letter}
              aria-label={t(en, arabic)} title={`${t(en, arabic)} (${letter})`} onClick={() => setTool(id)}
            >
              <Icon size={20} aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className="wb-pill" role="group" aria-label={t('Colour and size', 'اللون والحجم')}>
          <span className="wb-inline">{swatches}<i className="wb-sep" />{sizes}</span>
          <span className="wb-anchor wb-compact" ref={anchor('style')}>
            <button
              type="button" className="wb-btn" aria-expanded={menu === 'style'} aria-controls={`${uid}-style`}
              aria-label={t('Colour and size', 'اللون والحجم')} title={t('Colour and size', 'اللون والحجم')} onClick={() => toggle('style')}
            >
              <Palette size={20} aria-hidden="true" />
              <i className="wb-current" style={{ '--c': cssColor(color) } as CSSProperties} />
            </button>
            {menu === 'style' && (
              <div id={`${uid}-style`} className="wb-pop wb-style" role="group" aria-label={t('Colour and size', 'اللون والحجم')}>
                <div className="wb-grid">{swatches}</div>
                <div className="wb-row">{sizes}</div>
              </div>
            )}
          </span>
        </div>
        <div className="wb-pill" role="group" aria-label={t('Actions', 'الإجراءات')}>
          <button
            type="button" className="wb-btn wb-flip" disabled={!history.past.length} aria-keyshortcuts="Control+Z Meta+Z"
            aria-label={t('Undo', 'تراجع')} title={t('Undo', 'تراجع')} onClick={() => setHistory(undo)}
          >
            <Undo2 size={20} aria-hidden="true" />
          </button>
          <button
            type="button" className="wb-btn wb-flip" disabled={!history.future.length} aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
            aria-label={t('Redo', 'إعادة')} title={t('Redo', 'إعادة')} onClick={() => setHistory(redo)}
          >
            <Redo2 size={20} aria-hidden="true" />
          </button>
          <span className="wb-anchor" ref={anchor('clear')}>
            <button
              type="button" className="wb-btn" disabled={!strokes.length} aria-expanded={menu === 'clear'} aria-controls={`${uid}-clear`}
              aria-label={t('Clear board', 'مسح السبورة')} title={t('Clear board', 'مسح السبورة')} onClick={() => toggle('clear')}
            >
              <Trash2 size={20} aria-hidden="true" />
            </button>
            {menu === 'clear' && (
              <div id={`${uid}-clear`} className="wb-pop wb-confirm" role="alertdialog" aria-labelledby={`${uid}-clear-title`} aria-describedby={`${uid}-clear-note`}>
                <strong id={`${uid}-clear-title`}>{t('Clear the whole board?', 'مسح السبورة بالكامل؟')}</strong>
                <span id={`${uid}-clear-note`}>{t('You can undo this.', 'يمكنك التراجع عن ذلك.')}</span>
                <div className="wb-row">
                  <button type="button" className="wb-text" autoFocus onClick={() => setMenu(null)}>{t('Cancel', 'إلغاء')}</button>
                  <button type="button" className="wb-text wb-danger" onClick={() => { setMenu(null); commit(() => []) }}>
                    {t('Clear', 'مسح')}
                  </button>
                </div>
              </div>
            )}
          </span>
          <span className="wb-anchor" ref={anchor('export')}>
            <button
              type="button" className="wb-btn" disabled={!strokes.length} aria-expanded={menu === 'export'} aria-controls={`${uid}-export`}
              aria-label={t('Export PNG', 'تصدير PNG')} title={t('Export PNG', 'تصدير PNG')} onClick={() => toggle('export')}
            >
              <Download size={20} aria-hidden="true" />
            </button>
            {menu === 'export' && (
              <div id={`${uid}-export`} className="wb-pop wb-menu" role="group" aria-label={t('Export PNG', 'تصدير PNG')}>
                <button type="button" className="wb-text" autoFocus onClick={() => exportPng(false)}>
                  <ImageDown size={18} aria-hidden="true" />{t('Dark background', 'خلفية داكنة')}
                </button>
                <button type="button" className="wb-text" onClick={() => exportPng(true)}>
                  <span className="wb-checker" aria-hidden="true" />{t('Transparent', 'خلفية شفافة')}
                </button>
              </div>
            )}
          </span>
        </div>
      </div>
      <p className="wb-toast" role="status">{notice}</p>
    </section>
  )
}
