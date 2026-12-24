import type { Artifact } from '@beyond/shared'

export type DiagramData = Extract<Artifact, { kind: 'diagram' }>['data']
export type Point = { x: number; y: number }
/** Width in px of a single line of node text. */
export type Measure = (text: string) => number

/** Node centre (x, y), size, wrapped text and depth (layer or tree depth, drives the wave timing). */
export interface LaidNode {
  id: string; label: string; x: number; y: number; w: number; h: number; lines: string[]
  depth: number; color: string | undefined; branch: number; root: boolean
}
/**
 * `via` are fixed waypoints (long flow edges) or the bend of a loop's arc; `hub` is the ring centre for radial
 * spokes; `shift` moves each of two opposite arrows sideways so both stay visible.
 */
export interface LaidEdge {
  from: string; to: string; label: string | undefined; via: Point[]
  depth: number; span: number; back: boolean; hub: Point | undefined; shift?: number
}
export type Axis = 'h' | 'v' | 'radial'
export interface Layout { kind: DiagramData['layout']; axis: Axis; nodes: LaidNode[]; edges: LaidEdge[]; width: number; height: number; maxDepth: number }

export const LINE_HEIGHT = 17
export const PAD_X = 14
export const PAD_Y = 10
const MAX_TEXT = 150
const MIN_W = 66

// Approximate Inter 500 at 13px; the view passes a canvas measure for exact widths.
export const estimate: Measure = text => {
  let w = 0
  for (const ch of text) {
    if (/[ilI.,:;'|!jtf\s]/.test(ch)) w += 3.7
    else if (/[mwMW@%]/.test(ch)) w += 10.6
    else if (/[A-Z]/.test(ch)) w += 8.6
    else if (/[\u0600-\u06ff]/.test(ch)) w += 6.4
    else w += 7.1
  }
  return w
}

/** Greedy word wrap to at most `maxLines`, breaking over-long words and ending with an ellipsis. */
export function wrapLabel(label: string, max: number, measure: Measure = estimate, maxLines = 3): string[] {
  const lines: string[] = []
  let cur = ''
  for (const word of label.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word
    if (measure(next) <= max) { cur = next; continue }
    if (cur) lines.push(cur)
    let rest = word
    while (measure(rest) > max && rest.length > 1) {
      let i = rest.length - 1
      while (i > 1 && measure(rest.slice(0, i)) > max) i--
      lines.push(rest.slice(0, i))
      rest = rest.slice(i)
    }
    cur = rest
  }
  if (cur) lines.push(cur)
  if (lines.length <= maxLines) return lines.length ? lines : ['']
  let last = lines.slice(maxLines - 1).join(' ')
  while (last.length > 1 && measure(last + '…') > max) last = last.slice(0, -1)
  return [...lines.slice(0, maxLines - 1), last.trimEnd() + '…']
}

type Ix = { a: number; b: number; i: number }
const filled = (n: number, v: number): number[] => Array.from({ length: n }, () => v)

function sizeNodes(data: DiagramData, measure: Measure): LaidNode[] {
  return data.nodes.map(n => {
    const lines = wrapLabel(n.label, MAX_TEXT, measure)
    const text = Math.max(...lines.map(measure))
    return {
      id: n.id, label: n.label, x: 0, y: 0, w: Math.max(MIN_W, Math.ceil(text) + PAD_X * 2), h: lines.length * LINE_HEIGHT + PAD_Y * 2,
      lines, depth: 0, color: n.color, branch: -1, root: false,
    }
  })
}

function indexEdges(data: DiagramData): Ix[] {
  const at = new Map(data.nodes.map((n, i) => [n.id, i]))
  const out: Ix[] = []
  data.edges.forEach((e, i) => {
    const a = at.get(e.from), b = at.get(e.to)
    if (a !== undefined && b !== undefined) out.push({ a, b, i })
  })
  return out
}

function edgeOut(data: DiagramData, e: Ix, depth: number, span: number, back: boolean, via: Point[] = [], hub?: Point): LaidEdge {
  const src = data.edges[e.i]!
  return { from: src.from, to: src.to, label: src.label, via, depth, span: Math.max(1, span), back, hub }
}

/** Shift so the top-left of everything is (0, 0) and report the extent. */
function normalise(nodes: LaidNode[], edges: LaidEdge[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const n of nodes) { x0 = Math.min(x0, n.x - n.w / 2); y0 = Math.min(y0, n.y - n.h / 2); x1 = Math.max(x1, n.x + n.w / 2); y1 = Math.max(y1, n.y + n.h / 2) }
  for (const e of edges) for (const p of e.via) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  const move = (p: Point) => { p.x -= x0; p.y -= y0 }
  nodes.forEach(move)
  for (const e of edges) { e.via.forEach(move); if (e.hub) move(e.hub) }
  return { width: x1 - x0, height: y1 - y0 }
}

// ── Flow: layered (Sugiyama-style) ─────────────────────────────────────────

/** DFS from sources in input order; an edge into a node still on the stack is a back-edge. */
export function backEdges(n: number, edges: Ix[]): Set<number> {
  const out: Ix[][] = Array.from({ length: n }, () => [])
  const indeg = filled(n, 0)
  for (const e of edges) if (e.a !== e.b) { out[e.a]!.push(e); indeg[e.b]!++ }
  const state = filled(n, 0) // 0 new, 1 on stack, 2 done
  const back = new Set<number>()
  const visit = (start: number) => {
    const stack: [number, number][] = [[start, 0]]
    state[start] = 1
    while (stack.length) {
      const top = stack[stack.length - 1]!
      const e = out[top[0]]![top[1]++]
      if (!e) { state[top[0]] = 2; stack.pop(); continue }
      if (state[e.b] === 1) back.add(e.i)
      else if (state[e.b] === 0) { state[e.b] = 1; stack.push([e.b, 0]) }
    }
  }
  for (let v = 0; v < n; v++) if (indeg[v] === 0 && state[v] === 0) visit(v)
  for (let v = 0; v < n; v++) if (state[v] === 0) visit(v)
  return back
}

function crossings(order: number[][], pos: Map<number, number>, segs: [number, number][], layerOf: number[]) {
  let total = 0
  for (let l = 0; l < order.length - 1; l++) {
    const s = segs.filter(([u]) => layerOf[u] === l)
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const [a, b] = s[i]!, [c, d] = s[j]!
      if ((pos.get(a)! - pos.get(c)!) * (pos.get(b)! - pos.get(d)!) < 0) total++
    }
  }
  return total
}

function layered(data: DiagramData, measure: Measure, dir: 'LR' | 'TB'): Layout {
  const nodes = sizeNodes(data, measure)
  const n = nodes.length
  const all = indexEdges(data)
  const back = backEdges(n, all)
  const fwd = all.filter(e => e.a !== e.b && !back.has(e.i))

  // Longest-path layering over the acyclic part, via Kahn's order.
  const layer = filled(n, 0)
  const indeg = filled(n, 0)
  const succ: number[][] = Array.from({ length: n }, () => [])
  for (const e of fwd) { indeg[e.b]!++; succ[e.a]!.push(e.b) }
  const queue = nodes.map((_, i) => i).filter(i => indeg[i] === 0)
  const topo: number[] = []
  while (queue.length) {
    const v = queue.shift()!
    topo.push(v)
    for (const w of succ[v]!) { layer[w] = Math.max(layer[w]!, layer[v]! + 1); if (--indeg[w]! === 0) queue.push(w) }
  }
  // Pull side inputs (sources) next to the step they feed instead of leaving them in layer 0.
  for (let v = 0; v < n; v++) {
    const into = fwd.some(e => e.b === v)
    if (!into && succ[v]!.length) layer[v] = Math.max(0, Math.min(...succ[v]!.map(w => layer[w]!)) - 1)
  }

  // Dummy vertices for edges that skip layers, so they get their own lane.
  const layerOf = [...layer]
  const segs: [number, number][] = []
  const chains = new Map<number, number[]>()
  for (const e of fwd) {
    let prev = e.a
    const chain: number[] = []
    for (let l = layer[e.a]! + 1; l < layer[e.b]!; l++) {
      const d = layerOf.length
      layerOf.push(l); chain.push(d); segs.push([prev, d]); prev = d
    }
    segs.push([prev, e.b])
    chains.set(e.i, chain)
  }
  const count = Math.max(...layerOf) + 1
  let order: number[][] = Array.from({ length: count }, () => [])
  layerOf.forEach((l, v) => order[l]!.push(v))

  const up: number[][] = layerOf.map(() => []), down: number[][] = layerOf.map(() => [])
  for (const [u, v] of segs) { down[u]!.push(v); up[v]!.push(u) }
  const indexOf = (ord: number[][]) => { const m = new Map<number, number>(); ord.forEach(row => row.forEach((v, i) => m.set(v, i))); return m }

  // Barycentre sweeps, keeping the order with the fewest crossings.
  let pos = indexOf(order)
  let best = order.map(r => [...r]), bestCross = crossings(order, pos, segs, layerOf)
  for (let it = 0; it < 24 && bestCross > 0; it++) {
    const downward = it % 2 === 0
    const ls = [...order.keys()]
    if (!downward) ls.reverse()
    for (const l of ls.slice(1)) {
      const row = order[l]!
      const key = new Map(row.map(v => {
        const nb = (downward ? up : down)[v]!
        return [v, nb.length ? nb.reduce((s, u) => s + pos.get(u)!, 0) / nb.length : pos.get(v)!]
      }))
      row.sort((a, b) => key.get(a)! - key.get(b)!)
      row.forEach((v, i) => pos.set(v, i))
    }
    const c = crossings(order, pos, segs, layerOf)
    if (c < bestCross) { bestCross = c; best = order.map(r => [...r]) }
  }
  order = best

  // Cross-axis coordinates: pack, then pull each vertex towards its neighbours while keeping order and spacing.
  const horizontal = dir === 'LR'
  const cross = (v: number) => (v < n ? (horizontal ? nodes[v]!.h : nodes[v]!.w) : 8)
  const along = (v: number) => (v < n ? (horizontal ? nodes[v]!.w : nodes[v]!.h) : 0)
  // Rows joined by arrows both ways need room for two labels each.
  const paired = fwd.some(e => all.some(o => o.a === e.b && o.b === e.a))
  const gap = horizontal ? (paired ? 62 : 22) : 26
  const sep = (a: number, b: number) => (cross(a) + cross(b)) / 2 + (a < n && b < n ? gap : 10)
  const c = filled(layerOf.length, 0)
  for (const row of order) {
    let at = 0
    row.forEach((v, i) => { if (i) at += sep(row[i - 1]!, v); c[v] = at })
    const mid = at / 2
    row.forEach(v => { c[v]! -= mid })
  }
  for (let it = 0; it < 12; it++) {
    const ls = [...order.keys()]
    if (it % 2) ls.reverse()
    for (const l of ls) {
      const row = order[l]!
      const want = row.map(v => {
        const nb = [...up[v]!, ...down[v]!]
        return nb.length ? nb.reduce((s, u) => s + c[u]!, 0) / nb.length : c[v]!
      })
      const f = [...want], b = [...want]
      for (let i = 1; i < row.length; i++) f[i] = Math.max(f[i]!, f[i - 1]! + sep(row[i - 1]!, row[i]!))
      for (let i = row.length - 2; i >= 0; i--) b[i] = Math.min(b[i]!, b[i + 1]! - sep(row[i]!, row[i + 1]!))
      row.forEach((v, i) => { c[v] = (f[i]! + b[i]!) / 2 })
    }
  }

  // Request and reply between neighbours: two straight arrows side by side, not one arcing around other nodes.
  const twin = (e: Ix) => Math.abs(layer[e.a]! - layer[e.b]!) === 1 && all.some(o => o.a === e.b && o.b === e.a)
  // Main-axis bands; widen a band's gap when its edges carry labels.
  const thick = filled(count, 0)
  layerOf.forEach((l, v) => { thick[l] = Math.max(thick[l]!, along(v)) })
  const labelRoom = filled(count, 0)
  for (const e of fwd) {
    const label = data.edges[e.i]!.label
    if (label) labelRoom[layer[e.a]!] = Math.max(labelRoom[layer[e.a]!]!, horizontal ? Math.min(150, measure(label) * 0.85 + 20) : twin(e) ? 66 : 22)
  }
  const band: number[] = []
  let at = 0
  for (let l = 0; l < count; l++) { band.push(at + thick[l]! / 2); at += thick[l]! + (horizontal ? 70 : 54) + labelRoom[l]! }

  const place = (v: number): Point => (horizontal ? { x: band[layerOf[v]!]!, y: c[v]! } : { x: c[v]!, y: band[layerOf[v]!]! })
  nodes.forEach((node, v) => { Object.assign(node, place(v)); node.depth = layer[v]! })
  const edges = all.map(e => {
    if (e.a === e.b) return edgeOut(data, e, layer[e.a]!, 1, false)
    if (twin(e)) return { ...edgeOut(data, e, layer[e.a]!, 1, false), shift: (back.has(e.i) ? 1 : -1) * (horizontal ? 12 : 16) }
    if (back.has(e.i)) return edgeOut(data, e, layer[e.a]!, 1, true)
    return edgeOut(data, e, layer[e.a]!, layer[e.b]! - layer[e.a]!, false, chains.get(e.i)!.map(place))
  })
  const { width, height } = normalise(nodes, edges)
  return { kind: 'flow', axis: horizontal ? 'h' : 'v', nodes, edges, width, height, maxDepth: count - 1 }
}

// ── Trees: spanning forest, then tidy placement ────────────────────────────

/** Breadth-first spanning forest. Roots are tried in the given order; unreached nodes start new trees. */
function forest(n: number, edges: Ix[], roots: number[], undirected: boolean) {
  const parent = filled(n, -1)
  const depth = filled(n, -1)
  const kids: number[][] = Array.from({ length: n }, () => [])
  const tree = new Set<number>()
  const nb: [number, number][][] = Array.from({ length: n }, () => [])
  for (const e of edges) {
    if (e.a === e.b) continue
    nb[e.a]!.push([e.b, e.i])
    if (undirected) nb[e.b]!.push([e.a, e.i])
  }
  const tops: number[] = []
  for (const r of [...roots, ...Array.from({ length: n }, (_, i) => i)]) {
    if (depth[r] !== -1) continue
    tops.push(r)
    depth[r] = 0
    const queue = [r]
    while (queue.length) {
      const v = queue.shift()!
      for (const [w, i] of nb[v]!) {
        if (depth[w] !== -1) continue
        depth[w] = depth[v]! + 1; parent[w] = v; kids[v]!.push(w); tree.add(i); queue.push(w)
      }
    }
  }
  return { parent, depth, kids, tree, tops }
}

function sources(n: number, edges: Ix[]) {
  const indeg = filled(n, 0)
  for (const e of edges) if (e.a !== e.b) indeg[e.b]!++
  return Array.from({ length: n }, (_, i) => i).filter(i => indeg[i] === 0)
}

/** The hub of a mind map or radial diagram: the first source that has children, else the best-connected node. */
function hubOf(n: number, edges: Ix[]) {
  const out = filled(n, 0), deg = filled(n, 0)
  for (const e of edges) if (e.a !== e.b) { out[e.a]!++; deg[e.a]!++; deg[e.b]!++ }
  const src = sources(n, edges).find(i => out[i]! > 0)
  if (src !== undefined) return src
  return deg.reduce((best, d, i) => (d > deg[best]! ? i : best), 0)
}

/** Lay out one subtree along a cross axis: each subtree owns a contiguous slot, parent centred on it. */
function tidy(kids: number[][], size: (v: number) => number, gap: number) {
  const ext: number[] = []
  const measureExt = (v: number): number => {
    const ks = kids[v]!
    const sum = ks.reduce((s, k) => s + measureExt(k), 0) + gap * Math.max(0, ks.length - 1)
    ext[v] = Math.max(size(v), sum)
    return ext[v]!
  }
  const pos: number[] = []
  const place = (v: number, start: number) => {
    pos[v] = start + ext[v]! / 2
    const ks = kids[v]!
    const sum = ks.reduce((s, k) => s + ext[k]!, 0) + gap * Math.max(0, ks.length - 1)
    let at = start + (ext[v]! - sum) / 2
    for (const k of ks) { place(k, at); at += ext[k]! + gap }
  }
  return { ext, pos, measureExt, place }
}

function treeLayout(data: DiagramData, measure: Measure, dir: 'LR' | 'TB'): Layout {
  const nodes = sizeNodes(data, measure)
  const n = nodes.length
  const all = indexEdges(data)
  const roots = sources(n, all)
  const f = forest(n, all, roots.length ? roots : [0], false)
  const horizontal = dir === 'LR'
  const t = tidy(f.kids, v => (horizontal ? nodes[v]!.h : nodes[v]!.w), horizontal ? 16 : 22)
  let at = 0
  for (const r of f.tops) { t.measureExt(r); t.place(r, at); at += t.ext[r]! + 44 }
  const maxDepth = Math.max(...f.depth)
  const thick = filled(maxDepth + 1, 0)
  nodes.forEach((node, v) => { thick[f.depth[v]!] = Math.max(thick[f.depth[v]!]!, horizontal ? node.w : node.h) })
  const band: number[] = []
  let m = 0
  for (const th of thick) { band.push(m + th / 2); m += th + (horizontal ? 64 : 58) }
  nodes.forEach((node, v) => {
    node.depth = f.depth[v]!
    node.root = node.depth === 0
    node.x = horizontal ? band[node.depth]! : t.pos[v]!
    node.y = horizontal ? t.pos[v]! : band[node.depth]!
  })
  const edges = all.map(e => edgeOut(data, e, f.depth[e.a]!, f.depth[e.b]! - f.depth[e.a]!, !f.tree.has(e.i) && f.depth[e.b]! < f.depth[e.a]!))
  const { width, height } = normalise(nodes, edges)
  return { kind: 'tree', axis: horizontal ? 'h' : 'v', nodes, edges, width, height, maxDepth }
}

/** Place components (each centred on its root at 0,0) in a row (radial) or column (mind map), main one first. */
function pack(nodes: LaidNode[], edges: LaidEdge[], groups: number[][], horizontal: boolean, gap: number) {
  let offset = 0
  const ids = new Map(nodes.map((nd, i) => [nd.id, i]))
  for (const g of groups) {
    let lo = Infinity, hi = -Infinity
    for (const v of g) {
      const nd = nodes[v]!
      lo = Math.min(lo, horizontal ? nd.x - nd.w / 2 : nd.y - nd.h / 2)
      hi = Math.max(hi, horizontal ? nd.x + nd.w / 2 : nd.y + nd.h / 2)
    }
    const shift = offset - lo
    const set = new Set(g)
    const move = (p: Point) => { if (horizontal) p.x += shift; else p.y += shift }
    for (const v of g) move(nodes[v]!)
    for (const e of edges) if (e.hub && set.has(ids.get(e.from)!)) move(e.hub)
    offset += hi - lo + gap
  }
}

function groupsOf(f: ReturnType<typeof forest>, n: number) {
  const top = (v: number): number => (f.parent[v] === -1 ? v : top(f.parent[v]!))
  const groups = new Map<number, number[]>()
  for (let v = 0; v < n; v++) { const r = top(v); groups.set(r, [...(groups.get(r) ?? []), v]) }
  return f.tops.map(r => groups.get(r)!)
}

function mindmap(data: DiagramData, measure: Measure): Layout {
  const nodes = sizeNodes(data, measure)
  const n = nodes.length
  const all = indexEdges(data)
  const f = forest(n, all, [hubOf(n, all)], true)
  const colGap = 54, rowGap = 12
  for (const r of f.tops) {
    const kids = f.kids[r]!
    const t = tidy(f.kids, v => nodes[v]!.h, rowGap)
    kids.forEach(k => t.measureExt(k))
    // Balance the two sides by subtree height; right side top→bottom, left side continues clockwise.
    const total = kids.reduce((s, k) => s + t.ext[k]!, 0)
    const right: number[] = [], left: number[] = []
    let acc = 0
    for (const k of kids) { (acc < total / 2 || !right.length ? right : left).push(k); acc += t.ext[k]! }
    left.reverse()
    nodes[r]!.root = true
    for (const [side, sign] of [[right, 1], [left, -1]] as const) {
      const cols: number[] = []
      const walk = (v: number) => { const d = f.depth[v]!; cols[d] = Math.max(cols[d] ?? 0, nodes[v]!.w); f.kids[v]!.forEach(walk) }
      side.forEach(walk)
      const colX: number[] = [0, nodes[r]!.w / 2 + colGap]
      for (let d = 2; d < cols.length; d++) colX[d] = colX[d - 1]! + cols[d - 1]! + colGap
      const height = side.reduce((s, k) => s + t.ext[k]!, 0) + rowGap * 1.6 * Math.max(0, side.length - 1)
      let at = -height / 2
      side.forEach(k => {
        t.place(k, at)
        at += t.ext[k]! + rowGap * 1.6
        const mark = (v: number) => {
          const nd = nodes[v]!
          nd.branch = kids.indexOf(k)
          nd.x = sign * (colX[f.depth[v]!]! + nd.w / 2)
          nd.y = t.pos[v]!
          f.kids[v]!.forEach(mark)
        }
        mark(k)
      })
    }
  }
  nodes.forEach((nd, v) => { nd.depth = f.depth[v]! })
  pack(nodes, [], groupsOf(f, n), false, 60)
  const edges = all.map(e => edgeOut(data, e, f.depth[e.a]!, Math.abs(f.depth[e.b]! - f.depth[e.a]!), false))
  const { width, height } = normalise(nodes, edges)
  return { kind: 'mindmap', axis: 'h', nodes, edges, width, height, maxDepth: Math.max(...f.depth) }
}

/** The longest loop closed by a back-edge, as node indices in arrow order. */
function loopOf(n: number, edges: Ix[]): number[] {
  const back = backEdges(n, edges)
  let best: number[] = []
  for (const e of edges) {
    if (!back.has(e.i)) continue
    const from = new Map([[e.b, -1]])
    for (const v of from.keys()) for (const o of edges) if (o.a === v && !back.has(o.i) && !from.has(o.b)) from.set(o.b, v)
    const loop: number[] = []
    for (let v = e.a; v !== -1; v = from.get(v)!) loop.unshift(v)
    if (loop.length > best.length) best = loop
  }
  return best
}

/** A cycle (water cycle, blood circulation) drawn as one: its steps clockwise on an ellipse, side inputs outside it. */
function ring(data: DiagramData, measure: Measure): Layout | null {
  const nodes = sizeNodes(data, measure)
  const all = indexEdges(data)
  const loop = loopOf(nodes.length, all)
  const m = loop.length
  if (m < 3 || m * 2 <= nodes.length) return null
  const spot = (i: number, k: number): Point => {
    const a = Math.PI * 2 * i / m - Math.PI / 2
    return { x: 1.5 * k * Math.cos(a), y: k * Math.sin(a) }
  }
  const at = new Map(loop.map((v, i) => [v, i]))
  const step = (e: Ix) => at.has(e.a) && at.get(e.b) === (at.get(e.a)! + 1) % m
  const labels = loop.map((v, i) => all.find(e => step(e) && e.a === v && at.get(v) === i)).map(e => data.edges[e!.i]!.label)
  // Grow until every arrow has room for its label between the two steps it joins.
  let r = 80
  const tight = (i: number) => {
    const a = nodes[loop[i]!]!, b = nodes[loop[(i + 1) % m]!]!, p = spot(i, r), q = spot(i + 1, r)
    const text = labels[i] ? measure(labels[i]!) * 0.86 + 18 : 0
    return Math.abs(p.x - q.x) < (a.w + b.w) / 2 + text + 36 && Math.abs(p.y - q.y) < (a.h + b.h) / 2 + (text ? 21 : 0) + 36
  }
  while (loop.some((_, i) => tight(i))) r += 10
  loop.forEach((v, i) => Object.assign(nodes[v]!, spot(i, r), { depth: i, branch: i }))

  const beside = new Map<number, number[]>()
  for (let v = 0; v < nodes.length; v++) {
    if (at.has(v)) continue
    const hosts = new Set(all.flatMap(e => (e.a === v ? [e.b] : e.b === v ? [e.a] : [])).filter(o => at.has(o)))
    // Linked to every step it is a hub, which the layout below draws; linked to a few, it stays in the middle of the loop.
    if (!hosts.size || hosts.size === m) return null
    if (hosts.size > 1) continue
    const host = [...hosts][0]!
    beside.set(host, [...(beside.get(host) ?? []), v])
  }
  for (const [host, guests] of beside) {
    const h = nodes[host]!, sideways = Math.abs(h.x) / 1.5 > Math.abs(h.y), out = (sideways ? h.x : h.y) < 0 ? -1 : 1
    guests.forEach((v, j) => {
      const g = nodes[v]!, off = j - (guests.length - 1) / 2
      g.x = h.x + (sideways ? out * ((h.w + g.w) / 2 + 110) : off * 200)
      g.y = h.y + (sideways ? off * 80 : out * ((h.h + g.h) / 2 + 64))
      g.depth = h.depth
    })
  }
  const hit = nodes.some((a, i) => nodes.slice(i + 1).some(b => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 8 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 8))
  if (hit) return null
  // The bend that makes each arc follow the ellipse.
  const bend = r * (2 - Math.cos(Math.PI / m))
  const edges = all.map(e => edgeOut(data, e, nodes[e.a]!.depth, 1, false, step(e) ? [spot(at.get(e.a)! + 0.5, bend)] : []))
  const { width, height } = normalise(nodes, edges)
  return { kind: 'radial', axis: 'radial', nodes, edges, width, height, maxDepth: m - 1 }
}

function radial(data: DiagramData, measure: Measure): Layout {
  const cycle = ring(data, measure)
  if (cycle) return cycle
  const nodes = sizeNodes(data, measure)
  const n = nodes.length
  const all = indexEdges(data)
  const f = forest(n, all, [hubOf(n, all)], true)
  const leaves: number[] = []
  const count = (v: number): number => (leaves[v] = f.kids[v]!.length ? f.kids[v]!.reduce((s, k) => s + count(k), 0) : 1)
  for (const r of f.tops) {
    count(r)
    nodes[r]!.root = true
    const angle: number[] = [], wedge: number[] = []
    const spread = (v: number, a0: number, span: number) => {
      angle[v] = a0 + span / 2; wedge[v] = span
      let at = a0
      for (const k of f.kids[v]!) { const s = span * leaves[k]! / leaves[v]!; spread(k, at, s); at += s }
    }
    spread(r, -Math.PI / 2, Math.PI * 2)
    const members: number[] = []
    const collect = (v: number) => { members.push(v); f.kids[v]!.forEach(collect) }
    collect(r)
    const maxD = Math.max(...members.map(v => f.depth[v]!))
    const ring = [0]
    for (let d = 1; d <= maxD; d++) {
      const here = members.filter(v => f.depth[v] === d), before = members.filter(v => f.depth[v] === d - 1)
      const wMax = Math.max(...here.map(v => nodes[v]!.w)), wPrev = Math.max(...before.map(v => nodes[v]!.w))
      const hMax = Math.max(...here.map(v => nodes[v]!.h)), hPrev = Math.max(...before.map(v => nodes[v]!.h))
      // A ring must clear the previous one and leave each node an arc (chord) at least as wide as the widest node.
      let r = ring[d - 1]! + Math.max(wPrev + wMax, hPrev + hMax) / 2 + 40
      for (const v of here) r = Math.max(r, (Math.hypot(wMax, hMax) + 12) / (2 * Math.sin(Math.min(wedge[v]!, Math.PI) / 2)))
      ring.push(r)
    }
    for (const v of members) {
      const d = f.depth[v]!
      nodes[v]!.x = ring[d]! * Math.cos(angle[v]!)
      nodes[v]!.y = ring[d]! * Math.sin(angle[v]!)
      nodes[v]!.depth = d
      let b = v
      while (f.depth[b]! > 1) b = f.parent[b]!
      nodes[v]!.branch = d ? f.kids[r]!.indexOf(b) : -1
    }
  }
  // Every component is centred on its root at (0, 0) until packed; packing moves the hubs along.
  const edges = all.map(e => edgeOut(data, e, f.depth[e.a]!, Math.abs(f.depth[e.b]! - f.depth[e.a]!), false, [],
    f.tree.has(e.i) ? { x: 0, y: 0 } : undefined))
  pack(nodes, edges, groupsOf(f, n), true, 80)
  const { width, height } = normalise(nodes, edges)
  return { kind: 'radial', axis: 'radial', nodes, edges, width, height, maxDepth: Math.max(...f.depth) }
}

/** Fit scale of a layout into a viewport, capped at 1: once both fit, neither is more readable. */
const fitScale = (l: Layout, w: number, h: number) => Math.min(1, w / (l.width + 80), h / (l.height + 80))

/**
 * Lays out a diagram. `width`/`height` are the viewport; flows and trees try both directions and keep the
 * one that shows larger, defaulting to left→right for flows and top→bottom for trees.
 */
export function layoutDiagram(data: DiagramData, opts: { width?: number; height?: number; measure?: Measure } = {}): Layout {
  const measure = opts.measure ?? estimate
  const { width = 0, height = 0 } = opts
  if (data.layout === 'mindmap') return mindmap(data, measure)
  if (data.layout === 'radial') return radial(data, measure)
  const make = data.layout === 'flow' ? layered : treeLayout
  const [first, second] = data.layout === 'flow' ? ['LR', 'TB'] as const : ['TB', 'LR'] as const
  const a = make(data, measure, first)
  if (!(width > 0 && height > 0)) return a
  const b = make(data, measure, second)
  return fitScale(b, width, height) > fitScale(a, width, height) * 1.02 ? b : a
}

/** Mirror left↔right (right-to-left reading order for Arabic flows). */
export function mirror(l: Layout): Layout {
  const flip = (p: Point): Point => ({ x: l.width - p.x, y: p.y })
  return {
    ...l,
    nodes: l.nodes.map(nd => ({ ...nd, ...flip(nd) })),
    edges: l.edges.map(e => ({ ...e, via: e.via.map(flip), hub: e.hub && flip(e.hub) })),
  }
}
