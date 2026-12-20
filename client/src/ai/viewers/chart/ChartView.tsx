import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'
import { formatTick, formatValue, monotonePath, niceTicks, numericLabels, pieSlices, valueDomain, type ChartData } from './scale'
import './chart.css'

type Lang = 'en' | 'ar'
export interface ChartViewProps { data: ChartData; title: string; lang: Lang }

// Validated categorical order for dark surfaces (dataviz reference palette); colour follows the entity, never its rank.
const PALETTE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263']
const OTHER = '#8b919c'
const CHAR = 6.3 // average 11px Inter glyph width, for label room estimates
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)

type Tip = { x: number; y: number; title: string; rows: { color: string; name: string; value: string }[] }

/** Pie charts fold past eight slices into "Other" (largest first): never a generated ninth hue. */
function pieGroups(data: ChartData, other: string) {
  const idx = data.labels.map((_, i) => i)
  if (idx.length <= 8) return idx.map(i => ({ label: data.labels[i]!, color: PALETTE[i]!, members: [i] }))
  const first = data.series[0]!.values
  const sorted = [...idx].sort((a, b) => (first[b] ?? 0) - (first[a] ?? 0))
  return [...sorted.slice(0, 7).map((i, k) => ({ label: data.labels[i]!, color: PALETTE[k]!, members: [i] })),
    { label: other, color: OTHER, members: sorted.slice(7) }]
}

/** AI chart: bar, line, donut or scatter, with entry animation, tooltips, legend toggles and a data table. */
export function ChartView({ data, title, lang }: ChartViewProps) {
  const t = (en: string, ar: string) => (lang === 'ar' ? ar : en)
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const plot = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set())
  const [active, setActive] = useState<number | null>(null)
  const [tip, setTip] = useState<Tip | null>(null)
  const [table, setTable] = useState(false)

  useLayoutEffect(() => {
    const el = plot.current!
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const kind = data.chartType
  const pie = kind === 'pie'
  const other = t('Other', 'أخرى')
  const groups = useMemo(() => (pie ? pieGroups(data, other) : []), [data, pie, other])
  const legend = pie ? groups.map(g => ({ name: g.label, color: g.color })) : data.series.map((s, i) => ({ name: s.name, color: PALETTE[i]! }))
  const visible = data.series.map((_, i) => i).filter(i => pie || !hidden.has(i))
  const toggle = (i: number) => { setHidden(h => { const n = new Set(h); if (!n.delete(i)) n.add(i); return n }); setTip(null); setActive(null) }
  const replayKey = [...hidden].join(',')
  const typeName = { bar: t('Bar chart', 'مخطط أعمدة'), line: t('Line chart', 'مخطط خطي'), pie: t('Donut chart', 'مخطط دائري'), scatter: t('Scatter plot', 'مخطط نقاط') }[kind]

  // ── Cartesian geometry (bar, line, scatter) ──
  const g = useMemo(() => {
    const { w, h } = size
    const values = visible.flatMap(i => data.series[i]!.values)
    const yT = niceTicks(...valueDomain(values, kind), Math.max(2, Math.min(8, Math.round((h - 70) / 52))))
    const maxAbs = Math.max(...yT.ticks.map(Math.abs))
    const yText = yT.ticks.map(v => formatTick(v, yT.step, maxAbs))
    const left = Math.max(...yText.map(s => s.length)) * CHAR + 14 + (data.yLabel ? 20 : 0)
    const right = 16, top = 14
    const xs = kind === 'scatter' ? numericLabels(data.labels) : null
    const n = data.labels.length
    const inset = xs ? 14 : 0 // keep scatter dots off the frame
    const plotW = Math.max(10, w - left - right)
    const band = plotW / n
    const longest = Math.min(16, Math.max(...data.labels.map(l => l.length)))
    const flat = xs !== null || longest * CHAR <= band - 6
    const every = flat ? 1 : Math.max(1, Math.ceil((n * 15) / plotW))
    const bottom = (flat ? 26 : 16 + longest * CHAR * 0.64) + (data.xLabel ? 20 : 0)
    const plotH = Math.max(10, h - top - bottom)
    const y = (v: number) => top + plotH - ((v - yT.min) / (yT.max - yT.min)) * plotH
    const xT = xs ? niceTicks(Math.min(...xs), Math.max(...xs), Math.max(2, Math.min(10, Math.round(plotW / 90)))) : null
    const x = (i: number) => (xT && xs ? left + inset + ((xs[i]! - xT.min) / (xT.max - xT.min)) * (plotW - inset * 2) : left + band * (i + 0.5))
    const base = y(Math.min(Math.max(0, yT.min), yT.max))
    return { left, top, plotW, plotH, band, y, x, base, yT, yText, xT, inset, flat, every }
  }, [size, data, kind, visible.join()])

  // ── Donut geometry ──
  const donut = useMemo(() => {
    const cx = size.w / 2, cy = size.h / 2
    const R = Math.max(20, Math.min(210, Math.min(size.w, size.h) / 2 - 10))
    const rings = data.series.length
    const thick = Math.min(R * 0.36, 62, (R * 0.6) / rings)
    return {
      cx, cy, R, thick, rings: data.series.map((s, ri) => {
        const vals = groups.map((gr, gi) => (hidden.has(gi) ? 0 : gr.members.reduce((sum, m) => sum + Math.max(0, s.values[m] ?? 0), 0)))
        return { outer: R - ri * (thick + 4), inner: R - ri * (thick + 4) - thick, slices: pieSlices(vals), total: vals.reduce((a, b) => a + b, 0) }
      }),
    }
  }, [size, data, groups, hidden])

  function cartesianTip(i: number): Tip {
    return {
      x: g.x(i) + (kind === 'bar' ? Math.min(g.band * 0.37, 6 + visible.length * 13) : 0),
      y: Math.min(...visible.map(s => g.y(data.series[s]!.values[i] ?? 0))),
      title: data.labels[i]!,
      rows: visible.map(s => ({ color: PALETTE[s]!, name: data.series[s]!.name, value: formatValue(data.series[s]!.values[i] ?? NaN) })),
    }
  }
  function pieTip(gi: number, ri = 0): Tip {
    const ring = donut.rings[ri]!, sl = ring.slices[gi]!
    const mid = (sl.start + sl.end) / 2, r = (ring.outer + ring.inner) / 2
    return {
      x: donut.cx + Math.sin(mid) * r, y: donut.cy - Math.cos(mid) * r, title: groups[gi]!.label,
      rows: donut.rings.map((rg, k) => ({ color: groups[gi]!.color, name: data.series[k]!.name, value: `${formatValue(rg.slices[gi]!.value)} · ${Math.round(rg.slices[gi]!.frac * 1000) / 10}%` })),
    }
  }

  function onMove(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    const px = e.clientX - r.left, py = e.clientY - r.top
    if (pie) {
      const dx = px - donut.cx, dy = py - donut.cy, dist = Math.hypot(dx, dy)
      const ri = donut.rings.findIndex(rg => dist <= rg.outer + 3 && dist >= rg.inner - 3)
      if (ri < 0) { setActive(null); setTip(null); return }
      const ang = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2)
      const gi = donut.rings[ri]!.slices.findIndex(s => s.frac > 0 && ang >= s.start && ang < s.end)
      if (gi < 0) { setActive(null); setTip(null); return }
      setActive(gi); setTip(pieTip(gi, ri))
      return
    }
    if (px < g.left - 8 || px > g.left + g.plotW + 8 || !visible.length) { setActive(null); setTip(null); return }
    let best = 0
    if (kind === 'scatter') {
      let d = Infinity
      data.labels.forEach((_, i) => visible.forEach(s => {
        const dd = Math.hypot(g.x(i) - px, g.y(data.series[s]!.values[i] ?? 0) - py)
        if (dd < d) { d = dd; best = i }
      }))
    } else best = Math.max(0, Math.min(data.labels.length - 1, Math.floor((px - g.left) / g.band)))
    setActive(best); setTip(cartesianTip(best))
  }
  const leave = () => { setActive(null); setTip(null) }

  function onKey(e: KeyboardEvent) {
    const count = pie ? groups.length : data.labels.length
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    let next: number | null = null
    if (step) next = active === null ? (step > 0 ? 0 : count - 1) : (active + step + count) % count
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = count - 1
    else if (e.key === 'Escape') { leave(); return }
    if (next === null) return
    e.preventDefault()
    setActive(next)
    setTip(pie ? pieTip(next) : cartesianTip(next))
  }

  const announce = tip ? `${tip.title}: ${tip.rows.map(r => `${r.name} ${r.value}`).join(', ')}` : ''
  const allHidden = !pie && !visible.length
  const emptyPie = pie && donut.rings.every(r => r.total === 0)

  return <figure className="cv" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
    <header className="cv-head">
      <figcaption><bdi>{title}</bdi><span>{typeName}{data.yLabel ? ` · ${data.yLabel}` : ''}</span></figcaption>
      <button type="button" className="cv-chip cv-table-toggle" data-gesture="" aria-pressed={table} onClick={() => setTable(v => !v)}>
        {table ? <ChartColumn size={14}/> : <Table2 size={14}/>}{table ? t('Show chart', 'عرض المخطط') : t('Show data', 'عرض البيانات')}
      </button>
    </header>
    {legend.length > 1 && <div className="cv-legend" role="group" aria-label={t('Toggle series', 'إظهار أو إخفاء السلاسل')}>
      {legend.map((l, i) => <button key={i} type="button" className="cv-chip" data-gesture="" aria-pressed={!hidden.has(i)} onClick={() => toggle(i)}
        onPointerEnter={() => { if (pie && !hidden.has(i)) { setActive(i); setTip(pieTip(i)) } }} onPointerLeave={() => { if (pie) leave() }}>
        <i style={{ background: l.color }}/><bdi>{l.name}</bdi>
      </button>)}
    </div>}
    <div ref={plot} className="cv-plot" hidden={table} tabIndex={0} role="group" aria-roledescription={t('chart', 'مخطط')}
      aria-label={`${title}. ${typeName}. ${t('Use arrow keys to read values.', 'استخدم مفاتيح الأسهم لقراءة القيم.')}`} onKeyDown={onKey} onBlur={leave}>
      {size.w > 0 && size.h > 0 && <svg className="cv-svg" width={size.w} height={size.h} data-hand-pointer="" onPointerMove={onMove} onPointerLeave={leave} onPointerDown={onMove} aria-hidden="true">
        <defs>{data.series.map((_, i) => <linearGradient key={i} id={`${uid}a${i}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={PALETTE[i]} stopOpacity=".28"/><stop offset="1" stopColor={PALETTE[i]} stopOpacity="0"/>
        </linearGradient>)}</defs>
        {pie ? <g>
          <g key={replayKey} className="cv-donut" style={{ transformOrigin: `${donut.cx}px ${donut.cy}px` }}>
            {donut.rings.map((ring, ri) => ring.slices.map((s, gi) => s.frac > 0 && <path key={`${ri}-${gi}`}
              className="cv-slice" data-active={active === gi || undefined} d={arc(donut.cx, donut.cy, ring.inner, ring.outer, s.start, s.end)}
              fill={groups[gi]!.color} style={{ '--mx': `${Math.sin((s.start + s.end) / 2) * 5}px`, '--my': `${-Math.cos((s.start + s.end) / 2) * 5}px`, '--delay': `${(s.start / (Math.PI * 2)) * 0.5 + ri * 0.1}s` } as CSSProperties}/>))}
          </g>
          {!emptyPie && <>
            <text className="cv-center-value" x={donut.cx} y={donut.cy + 2} textAnchor="middle">
              {formatValue(active !== null && tip ? donut.rings[0]!.slices[active]!.value : donut.rings[0]!.total)}
            </text>
            <text className="cv-center-label" x={donut.cx} y={donut.cy + 22} textAnchor="middle">
              {clip(active !== null && tip ? groups[active]!.label : t('Total', 'المجموع'), 22)}
            </text>
          </>}
        </g> : <>
          {g.yT.ticks.map((v, i) => <g key={v} className="cv-grid">
            <line x1={g.left} x2={g.left + g.plotW} y1={g.y(v)} y2={g.y(v)} data-zero={v === 0 || undefined}/>
            <text x={g.left - 8} y={g.y(v) + 3.5} textAnchor="end">{g.yText[i]}</text>
          </g>)}
          {g.xT ? g.xT.ticks.map(v => <text key={v} className="cv-xtick" x={g.left + g.inset + ((v - g.xT!.min) / (g.xT!.max - g.xT!.min)) * (g.plotW - g.inset * 2)} y={g.top + g.plotH + 18} textAnchor="middle">{formatTick(v, g.xT!.step, Math.max(...g.xT!.ticks.map(Math.abs)))}</text>)
            : data.labels.map((l, i) => i % g.every === 0 && (g.flat
              ? <text key={i} className="cv-xtick" x={g.x(i)} y={g.top + g.plotH + 18} textAnchor="middle">{l}</text>
              : <text key={i} className="cv-xtick" textAnchor="end" transform={`translate(${g.x(i) + 3} ${g.top + g.plotH + 12}) rotate(-40)`}>{clip(l, 16)}</text>))}
          {data.yLabel && <text className="cv-axis-title" transform={`translate(14 ${g.top + g.plotH / 2}) rotate(-90)`} textAnchor="middle">{data.yLabel}</text>}
          {data.xLabel && <text className="cv-axis-title" x={g.left + g.plotW / 2} y={size.h - 6} textAnchor="middle">{data.xLabel}</text>}
          {active !== null && kind !== 'scatter' && (kind === 'bar'
            ? <rect className="cv-hover-band" x={g.left + g.band * active + 2} y={g.top} width={Math.max(0, g.band - 4)} height={g.plotH} rx={8}/>
            : <line className="cv-crosshair" x1={g.x(active)} x2={g.x(active)} y1={g.top} y2={g.top + g.plotH}/>)}
          <g key={replayKey}>
            {kind === 'bar' && <Bars data={data} visible={visible} g={g}/>}
            {kind === 'line' && visible.map((s, k) => {
              const pts = data.series[s]!.values.map((v, i) => ({ x: g.x(i), y: g.y(v) }))
              const line = monotonePath(pts)
              return <g key={s} style={{ '--c': PALETTE[s], '--delay': `${k * 0.15}s` } as CSSProperties}>
                {visible.length === 1 && pts.length > 1 && <path className="cv-area" d={`${line}L${pts[pts.length - 1]!.x} ${g.base}L${pts[0]!.x} ${g.base}Z`} fill={`url(#${uid}a${s})`}/>}
                <path className="cv-line" d={line} pathLength={1}/>
                {pts.map((p, i) => (pts.length <= 24 || active === i) && <circle key={i} className="cv-dot" data-active={active === i || undefined}
                  cx={p.x} cy={p.y} r={active === i ? 5.5 : 4} style={{ '--delay': `${0.5 + k * 0.15 + (i / pts.length) * 0.7}s` } as CSSProperties}/>)}
              </g>
            })}
            {kind === 'scatter' && visible.map(s => data.series[s]!.values.map((v, i) => <circle key={`${s}-${i}`} className="cv-dot cv-point"
              data-active={active === i || undefined} cx={g.x(i)} cy={g.y(v)} r={active === i ? 7 : 5.5}
              style={{ '--c': PALETTE[s], '--delay': `${(i / data.labels.length) * 0.6 + s * 0.08}s` } as CSSProperties}/>))}
          </g>
        </>}
        {(allHidden || emptyPie) && <text className="cv-empty" x={size.w / 2} y={size.h / 2} textAnchor="middle">
          {allHidden ? t('All series are hidden', 'كل السلاسل مخفية') : t('Nothing to show', 'لا توجد بيانات للعرض')}
        </text>}
      </svg>}
      {tip && <div className="cv-tip" dir={lang === 'ar' ? 'rtl' : 'ltr'} data-flip={tip.x > size.w * 0.6 || undefined} style={{ left: tip.x, top: Math.max(44, tip.y) }}>
        <bdi className="cv-tip-title">{tip.title}</bdi>
        {tip.rows.map((r, i) => <div key={i}><i style={{ background: r.color }}/><bdi>{r.name}</bdi><b dir="ltr">{r.value}</b></div>)}
      </div>}
      <p className="cv-sr" aria-live="polite">{announce}</p>
    </div>
    <div className={table ? 'cv-table' : 'cv-table cv-sr'}>
      <table>
        <caption className="cv-sr">{title}</caption>
        <thead><tr><th scope="col">{data.xLabel ?? t('Label', 'التسمية')}</th>{data.series.map((s, i) => <th key={i} scope="col">{s.name}</th>)}</tr></thead>
        <tbody>{data.labels.map((l, i) => <tr key={i}><th scope="row"><bdi>{l}</bdi></th>
          {data.series.map((s, k) => <td key={k} dir="ltr">{formatValue(s.values[i] ?? NaN)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  </figure>
}

type Geo = { left: number; band: number; x: (i: number) => number; y: (v: number) => number; base: number }

/** Grouped columns, ≤24px thick with a 2px gap, rounded only at the data end, growing from the baseline. */
function Bars({ data, visible, g }: { data: ChartData; visible: number[]; g: Geo }) {
  const m = visible.length
  const bw = Math.max(1.5, Math.min(24, (g.band * 0.74 - (m - 1) * 2) / m))
  const group = m * bw + (m - 1) * 2
  return <>{data.labels.map((_, i) => visible.map((s, k) => {
    const v = data.series[s]!.values[i] ?? 0
    const x = g.x(i) - group / 2 + k * (bw + 2)
    return <path key={`${s}-${i}`} className="cv-bar" d={bar(x, bw, g.base, g.y(v))} fill={PALETTE[s]}
      style={{ transformOrigin: `0 ${g.base}px`, '--delay': `${(i / data.labels.length) * 0.5 + k * 0.06}s` } as CSSProperties}/>
  }))}</>
}

function bar(x: number, w: number, base: number, end: number) {
  const r = Math.min(4, w / 2, Math.abs(base - end))
  if (end <= base) return `M${x} ${base}V${end + r}Q${x} ${end} ${x + r} ${end}H${x + w - r}Q${x + w} ${end} ${x + w} ${end + r}V${base}Z`
  return `M${x} ${base}V${end - r}Q${x} ${end} ${x + r} ${end}H${x + w - r}Q${x + w} ${end} ${x + w} ${end - r}V${base}Z`
}

/** Donut segment between radii, clockwise from 12 o'clock, with a hairline gap between neighbours. */
function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number) {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) {
    // A full ring cannot be one arc: draw two halves on each radius.
    return `M${cx} ${cy - r1}A${r1} ${r1} 0 1 1 ${cx} ${cy + r1}A${r1} ${r1} 0 1 1 ${cx} ${cy - r1}Z`
      + `M${cx} ${cy - r0}A${r0} ${r0} 0 1 0 ${cx} ${cy + r0}A${r0} ${r0} 0 1 0 ${cx} ${cy - r0}Z`
  }
  const pad = Math.min(0.012, (a1 - a0) / 4)
  a0 += pad; a1 -= pad
  const p = (r: number, a: number) => `${cx + Math.sin(a) * r} ${cy - Math.cos(a) * r}`
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M${p(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${p(r0, a0)}Z`
}
