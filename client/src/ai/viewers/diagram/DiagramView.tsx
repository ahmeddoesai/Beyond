import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { Maximize, Minus, Plus, RotateCcw } from 'lucide-react'
import { estimate, layoutDiagram, mirror, LINE_HEIGHT, PAD_Y, type DiagramData, type LaidNode, type Layout, type Point } from './layout'
import { edgeGeometry, placeLabels, selfLoop, type Box, type EdgeGeom } from './geometry'
import './diagram.css'

type Lang = 'en' | 'ar'
export interface DiagramViewProps { data: DiagramData; title: string; lang: Lang }
type Cam = { x: number; y: number; k: number }
type Size = { w: number; h: number }

// Branch accents for mind maps and radial diagrams: bright enough to glow on dark glass.
const BRANCH = ['#7cc0ff', '#ffab76', '#5fe0c0', '#ffd166', '#ff8fbf', '#9be38f', '#b3a6ff', '#ff8a8a']
const PERIOD = 2.4 // seconds between pulses on an edge
const TRAVEL = PERIOD * 0.4 // a pulse spends 40% of the period on the line (see dv-pulse keyframes)
const MIN_K = 0.12, MAX_K = 3, READABLE = 0.5, MAX_PULSES = 110
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const RTL_TEXT = /[\u0590-\u08ff]/

let ctx: CanvasRenderingContext2D | null | undefined
function measure(text: string) {
  if (ctx === undefined) {
    ctx = document.createElement('canvas').getContext('2d')
    if (ctx) ctx.font = '500 13px Inter, system-ui, sans-serif'
  }
  return ctx ? ctx.measureText(text).width : estimate(text)
}

const keys = new WeakMap<object, number>()
let seq = 0
const keyOf = (o: object) => { let k = keys.get(o); if (k === undefined) keys.set(o, (k = ++seq)); return k }

const nodeColor = (n: LaidNode) => n.color ?? (n.branch >= 0 ? BRANCH[n.branch % BRANCH.length]! : 'var(--dv-accent)')

/**
 * Camera that shows everything. With `readable`, never start below a legible zoom: big diagrams then open
 * on their start (flows, trees) or their root (maps), and the Fit button gives the overview.
 */
function fitCamera(boxes: (Box & { root: boolean })[], geoms: EdgeGeom[], { w, h }: Size, readable?: { layout: Layout; rtl: boolean }): Cam {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const take = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  for (const b of boxes) { take(b.x - b.w / 2, b.y - b.h / 2); take(b.x + b.w / 2, b.y + b.h / 2) }
  for (const g of geoms) for (const p of g.hull) take(p.x, p.y)
  const side = 26, top = Math.min(66, h * 0.15), bottom = Math.min(62, h * 0.14), inner = h - top - bottom
  const k = clamp(Math.min((w - side * 2) / (x1 - x0 || 1), inner / (y1 - y0 || 1)), MIN_K, 1.15)
  const centred = { k, x: (w - (x1 - x0) * k) / 2 - x0 * k, y: top + (inner - (y1 - y0) * k) / 2 - y0 * k }
  if (!readable || k >= READABLE) return centred
  const { layout, rtl } = readable
  const r = READABLE
  const root = layout.kind === 'mindmap' || layout.kind === 'radial' ? boxes.find(b => b.root) : undefined
  if (root) return { k: r, x: w / 2 - root.x * r, y: top + inner / 2 - root.y * r }
  const fits = { x: (w - (x1 - x0) * r) / 2 - x0 * r, y: top + (inner - (y1 - y0) * r) / 2 - y0 * r }
  if (layout.axis === 'v') return { k: r, x: fits.x, y: (y1 - y0) * r <= inner ? fits.y : top - y0 * r }
  return { k: r, x: (x1 - x0) * r <= w - side * 2 ? fits.x : rtl ? w - side - x1 * r : side - x0 * r, y: fits.y }
}

function zoomAt(c: Cam, p: Point, factor: number): Cam {
  const k = clamp(c.k * factor, MIN_K, MAX_K), r = k / c.k
  return { k, x: p.x - (p.x - c.x) * r, y: p.y - (p.y - c.y) * r }
}

/** Interactive AI diagram: glass nodes, self-drawing arrows and a travelling wave of light. */
export function DiagramView({ data, title, lang }: DiagramViewProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<Size>({ w: 0, h: 0 })
  // The first measured viewport picks the layout direction; later resizes only refit the camera.
  const [first, setFirst] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = wrap.current!
    const read = () => {
      const s = { w: el.clientWidth, h: el.clientHeight }
      setSize(s)
      if (s.w > 0 && s.h > 0) setFirst(f => f ?? s)
    }
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const layout = useMemo(() => {
    if (!first) return null
    const l = layoutDiagram(data, { width: first.w, height: first.h, measure })
    return lang === 'ar' && l.axis === 'h' && l.kind !== 'mindmap' ? mirror(l) : l
  }, [data, first, lang])
  return <div className="dv" ref={wrap} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    {/* Stays mounted while hidden (size 0) so a minimised window keeps its camera and dragged nodes. */}
    {layout && <Scene key={keyOf(layout)} layout={layout} size={size} title={title} lang={lang}/>}
  </div>
}

function Scene({ layout, size, title, lang }: { layout: Layout; size: Size; title: string; lang: Lang }) {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const readable = { layout, rtl: lang === 'ar' }
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const svg = useRef<SVGSVGElement>(null)
  const [moved, setMoved] = useState<Record<string, Point>>({})
  const [selected, setSelected] = useState<string | null>(null)
  const [replay, setReplay] = useState(0)
  const [smooth, setSmooth] = useState(false)
  const touched = useRef(false) // once the user moves the camera, stop refitting on resize

  const boxes = useMemo(() => layout.nodes.map(n => ({ ...n, ...moved[n.id] })), [layout, moved])
  const byId = useMemo(() => new Map(boxes.map(b => [b.id, b])), [boxes])
  // shortcut: radial hubs stay where the root was laid out, so dragging the root bends its spokes; fine for a demo.
  const geoms = useMemo(() => layout.edges.map(e => {
    const a = byId.get(e.from)!, b = byId.get(e.to)!
    return e.from === e.to ? selfLoop(a) : edgeGeometry(a, b, { axis: layout.axis, via: e.via, back: e.back, hub: e.hub, shift: e.shift })
  }), [layout, byId])
  const labelWidths = useMemo(() => layout.edges.map(e => e.label ? measure(e.label) * 0.86 + 18 : 0), [layout])
  // Opposite arrows stacked top to bottom keep their labels at their own ends, or the two would touch.
  const labelAt = useMemo(() => placeLabels(geoms, labelWidths, boxes, i => layout.axis === 'v' && layout.edges[i]!.shift !== undefined), [layout, geoms, labelWidths, boxes])
  const [cam, setCam] = useState<Cam>(() => fitCamera(layout.nodes, geoms, size, readable))

  const live = useRef({ cam, boxes, geoms, size, readable })
  useLayoutEffect(() => { live.current = { cam, boxes, geoms, size, readable } })
  // Refit when the window is resized, until the user takes over.
  useLayoutEffect(() => {
    if (!touched.current) setCam(fitCamera(live.current.boxes, live.current.geoms, size, live.current.readable))
  }, [size])

  // Wave timing: arrows draw in depth by depth, then pulses leave each depth as the previous one lands.
  const timing = useMemo(() => {
    const step = clamp(2.4 / (layout.maxDepth + 1), 0.2, 0.46)
    const time = (d: number) => 0.15 + d * step
    const intro = time(layout.maxDepth) + 0.55
    const perDepth = new Map<number, number>(), seen = new Map<number, number>()
    for (const e of layout.edges) perDepth.set(e.depth, (perDepth.get(e.depth) ?? 0) + 1)
    const edges = layout.edges.map(e => {
      const j = seen.get(e.depth) ?? 0
      seen.set(e.depth, j + 1)
      const d0 = time(e.depth) + 0.1 + j * Math.min(0.05, (step * 0.6) / perDepth.get(e.depth)!)
      return { '--d0': `${d0.toFixed(3)}s`, '--dd': `${(step * e.span * 0.9).toFixed(3)}s`, '--pd': `${(intro + e.depth * TRAVEL).toFixed(3)}s`, '--pp': `${PERIOD * e.span}s` }
    })
    // Adaptive: pulses repaint every frame, so dense graphs pulse only their first MAX_PULSES edges in wave order.
    const rank = layout.edges.map((_, i) => i).sort((a, b) => layout.edges[a]!.depth - layout.edges[b]!.depth || a - b)
    const pulsing = new Set(rank.slice(0, MAX_PULSES))
    const linked = new Set(layout.edges.flatMap(e => [e.from, e.to]))
    const nodes = new Map(layout.nodes.map(n => [n.id, {
      '--nd': `${(n.depth ? time(n.depth) - 0.02 : 0.04).toFixed(3)}s`, '--fd': `${(intro + n.depth * TRAVEL).toFixed(3)}s`, flash: linked.has(n.id),
    }]))
    return { edges, nodes, pulsing }
  }, [layout])

  const near = useMemo(() => {
    if (!selected) return null
    const s = new Set([selected])
    for (const e of layout.edges) { if (e.from === selected) s.add(e.to); if (e.to === selected) s.add(e.from) }
    return s
  }, [layout, selected])

  // Tab order: by depth, then across.
  const order = useMemo(() => [...layout.nodes].sort((a, b) => a.depth - b.depth || (layout.axis === 'v' ? a.x - b.x : a.y - b.y) || a.x - b.x), [layout])

  const focusNode = (id: string) => svg.current?.querySelector<SVGGElement>(`[data-node="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })

  // Pan, pinch-zoom (two fingers or two hands) and node drags. Hand pointers are synthetic, so no capture for them.
  useEffect(() => {
    const el = svg.current!
    const pts = new Map<number, Point>()
    type Drag =
      | { kind: 'pan'; pid: number; start: Point; cam: Cam; moved: boolean }
      | { kind: 'node'; pid: number; start: Point; node: string; from: Point; moved: boolean }
      | { kind: 'pinch'; a: number; b: number; d0: number; mid: Point; cam: Cam }
    let drag: Drag | null = null
    const local = (e: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      const p = local(e)
      pts.set(e.pointerId, p)
      if (e.isTrusted) { try { el.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ } }
      setSmooth(false)
      if (pts.size >= 2) {
        const [[a, pa], [b, pb]] = [...pts.entries()] as [[number, Point], [number, Point]]
        drag = { kind: 'pinch', a, b, d0: Math.hypot(pa.x - pb.x, pa.y - pb.y) || 1, mid: { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, cam: live.current.cam }
        return
      }
      const hit = e.target === el ? document.elementFromPoint(e.clientX, e.clientY) : e.target
      const id = hit instanceof Element ? hit.closest<SVGGElement>('[data-node]')?.dataset.node : undefined
      const box = id ? live.current.boxes.find(b => b.id === id) : undefined
      drag = id && box ? { kind: 'node', pid: e.pointerId, start: p, node: id, from: { x: box.x, y: box.y }, moved: false }
        : { kind: 'pan', pid: e.pointerId, start: p, cam: live.current.cam, moved: false }
    }
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId) || !drag) return
      const p = local(e)
      pts.set(e.pointerId, p)
      if (drag.kind === 'pinch') {
        const pa = pts.get(drag.a), pb = pts.get(drag.b)
        if (!pa || !pb) return
        const k = clamp(drag.cam.k * Math.hypot(pa.x - pb.x, pa.y - pb.y) / drag.d0, MIN_K, MAX_K)
        const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }
        const wx = (drag.mid.x - drag.cam.x) / drag.cam.k, wy = (drag.mid.y - drag.cam.y) / drag.cam.k
        touched.current = true
        setCam({ k, x: mid.x - wx * k, y: mid.y - wy * k })
        return
      }
      if (e.pointerId !== drag.pid) return
      const dx = p.x - drag.start.x, dy = p.y - drag.start.y
      if (!drag.moved && Math.hypot(dx, dy) < 4) return
      drag.moved = true
      if (drag.kind === 'pan') {
        touched.current = true
        setCam({ ...drag.cam, x: drag.cam.x + dx, y: drag.cam.y + dy })
      } else {
        const { node, from } = drag, k = live.current.cam.k
        setMoved(m => ({ ...m, [node]: { x: from.x + dx / k, y: from.y + dy / k } }))
      }
    }
    const up = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return
      const d = drag
      if (d?.kind === 'pinch') {
        const rest = [...pts.entries()][0]
        drag = rest ? { kind: 'pan', pid: rest[0], start: rest[1], cam: live.current.cam, moved: true } : null
        return
      }
      if (!d || d.pid !== e.pointerId) return
      drag = null
      if (d.moved || e.type !== 'pointerup') return
      if (d.kind === 'node') { setSelected(s => (s === d.node ? null : d.node)); focusNode(d.node) } else setSelected(null)
    }
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      touched.current = true
      setSmooth(false)
      const p = local(e), unit = e.deltaMode === 1 ? 16 : 1
      setCam(c => zoomAt(c, p, Math.exp(-clamp(e.deltaY * unit, -120, 120) * (e.ctrlKey ? 0.01 : 0.0018))))
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [])

  const animateTo = (next: Cam) => { touched.current = true; setSmooth(true); setCam(next) }
  const zoomBy = (f: number) => animateTo(zoomAt(cam, { x: size.w / 2, y: size.h / 2 }, f))
  const fit = () => { touched.current = false; setSmooth(true); setCam(fitCamera(boxes, geoms, size)) }

  function onNodeKey(e: KeyboardEvent, id: string) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelected(s => (s === id ? null : id)); return }
    const dir = ({ ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]
    if (!dir) return
    e.preventDefault()
    e.stopPropagation()
    const here = byId.get(id)!
    // Prefer a connected node in that direction; fall back to any node, so nothing is unreachable.
    const pick = (ids: Iterable<string>) => {
      let best: string | null = null, score = Infinity
      for (const other of ids) {
        const o = byId.get(other)
        if (!o || other === id) continue
        const vx = o.x - here.x, vy = o.y - here.y, len = Math.hypot(vx, vy) || 1
        const cos = (vx * dir[0] + vy * dir[1]) / len
        if (cos < 0.3) continue
        if (len / cos < score) { score = len / cos; best = other }
      }
      return best
    }
    const linked = layout.edges.flatMap(ed => (ed.from === id ? [ed.to] : ed.to === id ? [ed.from] : []))
    const next = pick(linked) ?? pick(byId.keys())
    if (next) { setSelected(next); focusNode(next) }
  }

  function onNodeFocus(id: string) {
    const b = byId.get(id)!
    const sx = b.x * cam.k + cam.x, sy = b.y * cam.k + cam.y, m = 40
    if (sx < m || sy < m || sx > size.w - m || sy > size.h - m) animateTo({ ...cam, x: size.w / 2 - b.x * cam.k, y: size.h / 2 - b.y * cam.k })
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === '+' || e.key === '=') zoomBy(1.25)
    else if (e.key === '-' || e.key === '_') zoomBy(0.8)
    else if (e.key === '0') fit()
    else if (e.key === 'Escape') setSelected(null)
  }

  const kinds = { flow: t('Flow', 'مخطط انسيابي'), tree: t('Tree', 'شجرة'), mindmap: t('Mind map', 'خريطة ذهنية'), radial: t('Radial map', 'مخطط شعاعي') }
  const count = t(`${layout.nodes.length} ${layout.nodes.length === 1 ? 'node' : 'nodes'}`, `عدد العقد: ${layout.nodes.length}`)
  const halo = layout.edges.length <= 90 // adaptive: skip the pulse halo on dense graphs
  const grid = cam.k * 26 < 13 ? cam.k * 52 : cam.k * 26
  const sel = selected ? byId.get(selected) : undefined
  const edgeColor = layout.edges.map(e => nodeColor(byId.get(layout.kind === 'mindmap' || layout.kind === 'radial' ? e.to : e.from)!))
  const edgeState = (i: number) => (selected ? (layout.edges[i]!.from === selected || layout.edges[i]!.to === selected ? 'on' : 'off') : undefined)
  const nodeState = (id: string) => (near ? (id === selected ? 'on' : near.has(id) ? 'near' : 'off') : undefined)
  const camStyle = { transform: `translate(${cam.x}px,${cam.y}px) scale(${cam.k})` }
  const camClass = smooth ? 'dv-cam dv-smooth' : 'dv-cam'
  const hint = `${uid}-hint`

  return <div className="dv-scene" onKeyDown={onKey} style={{ '--gx': `${cam.x}px`, '--gy': `${cam.y}px`, '--gs': `${grid}px` } as CSSProperties}>
    <svg ref={svg} className="dv-svg" data-hand-pointer="" role="group" aria-roledescription={t('diagram', 'مخطط')}
      aria-label={`${title}. ${kinds[layout.kind]}, ${count}`} aria-describedby={hint}>
      <defs>
        <linearGradient id={`${uid}-glass`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".15"/><stop offset=".55" stopColor="#fff" stopOpacity=".045"/><stop offset="1" stopColor="#fff" stopOpacity=".03"/>
        </linearGradient>
      </defs>
      <g className={camClass} style={camStyle}>
        <g key={`e${replay}`} data-selecting={selected ? '' : undefined}>
          {geoms.map((g, i) => <g key={i} className="dv-edge" data-state={edgeState(i)} style={{ '--c': edgeColor[i]!, ...timing.edges[i] } as CSSProperties}>
            <path className="dv-line" d={g.d} pathLength={1}/>
            <path className="dv-head" d={g.head} pathLength={1}/>
          </g>)}
          {/* Labels come after every line, so no arrow is drawn across one. */}
          {layout.edges.map((e, i) => {
            const lw = labelWidths[i]!, p = labelAt[i]!
            return e.label && <g key={`l${i}`} className="dv-edge" data-state={edgeState(i)} style={{ '--c': edgeColor[i]!, ...timing.edges[i] } as CSSProperties}>
              <g className="dv-elabel" transform={`translate(${p.x} ${p.y})`}>
                <rect x={-lw / 2} y={-10.5} width={lw} height={21} rx={10.5}/>
                <text y={4} textAnchor="middle" direction={RTL_TEXT.test(e.label) ? 'rtl' : 'ltr'}>{e.label}</text>
              </g>
            </g>
          })}
        </g>
        <g key={`n${replay}`}>
          {order.map(n => {
            const b = byId.get(n.id)!, tm = timing.nodes.get(n.id)!
            const state = nodeState(n.id)
            const r = 13
            return <g key={n.id} data-node={n.id} className={n.root && layout.kind !== 'flow' ? 'dv-node dv-root' : 'dv-node'} data-state={state}
              transform={`translate(${b.x - n.w / 2} ${b.y - n.h / 2})`} tabIndex={0} role="button" aria-pressed={n.id === selected}
              aria-label={n.label} onKeyDown={e => onNodeKey(e, n.id)} onFocus={() => onNodeFocus(n.id)}
              style={{ '--c': nodeColor(n), '--nd': tm['--nd'] } as CSSProperties}>
              <title>{n.label}</title>
              <g className="dv-pop">
                <rect className="dv-ring" x={-5} y={-5} width={n.w + 10} height={n.h + 10} rx={r + 5}/>
                <rect className="dv-base" width={n.w} height={n.h} rx={r}/>
                <rect width={n.w} height={n.h} rx={r} fill={`url(#${uid}-glass)`} pointerEvents="none"/>
                <path className="dv-sheen" d={`M${r} .6H${n.w - r}`}/>
                <path className="dv-tint" d={`M${n.w * 0.3} .6H${n.w * 0.7}`}/>
                <text x={n.w / 2} y={PAD_Y + 12.5} textAnchor="middle" direction={RTL_TEXT.test(n.label) ? 'rtl' : 'ltr'}>
                  {n.lines.map((line, i) => <tspan key={i} x={n.w / 2} dy={i ? LINE_HEIGHT : 0}>{line}</tspan>)}
                </text>
              </g>
            </g>
          })}
        </g>
      </g>
    </svg>
    {/* Looping light lives in its own composited layer, so the static diagram above is painted once, not every frame. */}
    <svg className="dv-fx" aria-hidden="true">
      <g className={camClass} style={camStyle}>
        <g key={`p${replay}`}>
          {layout.edges.map((_, i) => (timing.pulsing.has(i) || edgeState(i) === 'on') &&
            <g key={i} className="dv-wave" data-state={edgeState(i)} style={{ '--c': edgeColor[i], ...timing.edges[i] } as CSSProperties}>
              {halo && <path className="dv-halo" d={geoms[i]!.d} pathLength={1}/>}
              <path className="dv-pulse" d={geoms[i]!.d} pathLength={1}/>
            </g>)}
          {layout.nodes.map(n => {
            const b = byId.get(n.id)!, tm = timing.nodes.get(n.id)!
            return tm.flash && <g key={n.id} className="dv-flash" data-state={nodeState(n.id)} transform={`translate(${b.x - n.w / 2} ${b.y - n.h / 2})`}
              style={{ '--c': nodeColor(n), '--fd': tm['--fd'] } as CSSProperties}>
              <rect className="dv-glow" x={-1} y={-1} width={n.w + 2} height={n.h + 2} rx={14}/>
              <rect className="dv-rim" width={n.w} height={n.h} rx={13}/>
            </g>
          })}
        </g>
      </g>
    </svg>
    <div className="dv-title" aria-hidden="true"><bdi>{title}</bdi><span>{kinds[layout.kind]} · {count}</span></div>
    {sel && <div className="dv-info" aria-live="polite">
      <bdi>{sel.label}</bdi>
      <span>{t(`${layout.edges.filter(e => e.to === sel.id).length} in · ${layout.edges.filter(e => e.from === sel.id).length} out`,
        `واردة ${layout.edges.filter(e => e.to === sel.id).length} · صادرة ${layout.edges.filter(e => e.from === sel.id).length}`)}</span>
    </div>}
    <div className="dv-tools" role="toolbar" aria-label={t('Diagram view', 'عرض المخطط')}>
      <button type="button" data-gesture="" onClick={() => zoomBy(0.8)} aria-label={t('Zoom out', 'تصغير')} title={t('Zoom out', 'تصغير')}><Minus size={16}/></button>
      <output aria-live="off" dir="ltr">{Math.round(cam.k * 100)}%</output>
      <button type="button" data-gesture="" onClick={() => zoomBy(1.25)} aria-label={t('Zoom in', 'تكبير')} title={t('Zoom in', 'تكبير')}><Plus size={16}/></button>
      <hr/>
      <button type="button" data-gesture="" onClick={fit} aria-label={t('Fit to view', 'ملاءمة العرض')} title={t('Fit to view', 'ملاءمة العرض')}><Maximize size={15}/></button>
      <button type="button" data-gesture="" onClick={() => setReplay(r => r + 1)} aria-label={t('Replay animation', 'إعادة الحركة')} title={t('Replay animation', 'إعادة الحركة')}><RotateCcw size={15}/></button>
    </div>
    <p id={hint} className="dv-sr">{t(
      'Drag to pan, scroll or pinch to zoom, drag a node to move it. Tab through nodes, arrow keys follow connections, Enter highlights a node and its neighbours, plus and minus zoom, 0 fits the view.',
      'اسحب للتحريك، ومرّر أو اضمم للتكبير، واسحب عقدة لنقلها. استخدم Tab للتنقل بين العقد، والأسهم لتتبع الروابط، وEnter لإبراز عقدة وجيرانها، و+ و− للتكبير، و0 لملاءمة العرض.')}</p>
  </div>
}
