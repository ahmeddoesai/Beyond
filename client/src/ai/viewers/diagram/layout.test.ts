import { describe, expect, it } from 'vitest'
import { backEdges, estimate, layoutDiagram, mirror, wrapLabel, type DiagramData, type Layout } from './layout'
import { edgeGeometry, placeLabels, selfLoop } from './geometry'

type Kind = DiagramData['layout']
const graph = (layout: Kind, labels: string[], edges: [number, number, string?][]): DiagramData => ({
  layout,
  nodes: labels.map((label, i) => ({ id: 'n' + i, label })),
  edges: edges.map(([a, b, label]) => ({ from: 'n' + a, to: 'n' + b, ...(label ? { label } : {}) })),
})

function overlaps(l: Layout) {
  const hits: string[] = []
  l.nodes.forEach((a, i) => l.nodes.slice(i + 1).forEach(b => {
    if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 0.5 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 0.5) hits.push(`${a.id}/${b.id}`)
  }))
  return hits
}

// Deterministic pseudo-random graph (LCG) so the big case is reproducible.
function random(layout: Kind, n: number, m: number, seed = 7): DiagramData {
  let s = seed
  const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648
  const labels = Array.from({ length: n }, (_, i) => `Step ${i} ${'word '.repeat(Math.floor(rnd() * 6))}`.trim())
  const edges: [number, number][] = []
  for (let i = 1; i < n; i++) edges.push([Math.floor(rnd() * i), i])
  while (edges.length < m) edges.push([Math.floor(rnd() * n), Math.floor(rnd() * n)])
  return graph(layout, labels, edges)
}

const process = graph('flow', ['Idea', 'Research the market', 'Plan', 'Design', 'Build', 'Test', 'Fix bugs', 'Launch', 'Measure', 'Marketing'],
  [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 4, 'retry'], [5, 7, 'pass'], [7, 8], [9, 7], [2, 7]])
const kinds: Kind[] = ['flow', 'tree', 'mindmap', 'radial']

describe('wrapLabel', () => {
  it('wraps to at most three lines that fit, with an ellipsis when cut', () => {
    const lines = wrapLabel('A very long label that keeps going well beyond what any single node could ever hold on three lines', 150)
    expect(lines).toHaveLength(3)
    expect(lines[2]!.endsWith('…')).toBe(true)
    for (const line of lines) expect(estimate(line)).toBeLessThanOrEqual(150)
  })
  it('breaks a single word that is wider than the node', () => {
    const lines = wrapLabel('Supercalifragilisticexpialidocious', 80)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(estimate(line)).toBeLessThanOrEqual(80)
  })
  it('keeps short labels intact', () => expect(wrapLabel('Plan', 150)).toEqual(['Plan']))
})

describe('layouts', () => {
  for (const kind of kinds) {
    it(`${kind}: small graphs do not overlap`, () => {
      const data = { ...process, layout: kind }
      for (const size of [{}, { width: 500, height: 420 }, { width: 1200, height: 800 }]) {
        const l = layoutDiagram(data, size)
        expect(l.nodes).toHaveLength(data.nodes.length)
        expect(overlaps(l)).toEqual([])
      }
    })
    it(`${kind}: deterministic`, () => {
      const data = random(kind, 30, 45)
      expect(layoutDiagram(data, { width: 900, height: 600 })).toEqual(layoutDiagram(data, { width: 900, height: 600 }))
    })
    it(`${kind}: 100 nodes, 200 edges, cycles and self-loops stay finite and apart`, () => {
      const data = random(kind, 100, 200, 42)
      data.edges.push({ from: 'n3', to: 'n3' })
      const l = layoutDiagram(data, { width: 1200, height: 800 })
      expect(l.edges).toHaveLength(201)
      for (const nd of l.nodes) { expect(Number.isFinite(nd.x) && Number.isFinite(nd.y)).toBe(true) }
      expect(overlaps(l)).toEqual([])
      expect(l.width).toBeGreaterThan(0)
    })
    it(`${kind}: disconnected pieces and lone nodes`, () => {
      const data = graph(kind, ['Hub', 'A', 'B', 'C', 'Island', 'Island 2', 'Alone'], [[0, 1], [0, 2], [2, 3], [4, 5]])
      const l = layoutDiagram(data, { width: 800, height: 600 })
      expect(overlaps(l)).toEqual([])
      for (const nd of l.nodes) { expect(nd.x).toBeGreaterThanOrEqual(0); expect(nd.y).toBeGreaterThanOrEqual(0) }
    })
  }

  it('flow: breaks cycles at back-edges and layers forward edges left to right', () => {
    const data = graph('flow', ['a', 'b', 'c', 'd'], [[0, 1], [1, 2], [2, 0], [2, 3]])
    const l = layoutDiagram(data)
    const depth = Object.fromEntries(l.nodes.map(nd => [nd.id, nd.depth]))
    expect(l.edges.filter(e => e.back).map(e => `${e.from}>${e.to}`)).toEqual(['n2>n0'])
    for (const e of l.edges.filter(e => !e.back)) expect(depth[e.to]!).toBeGreaterThan(depth[e.from]!)
    expect(backEdges(3, [{ a: 0, b: 1, i: 0 }, { a: 1, b: 0, i: 1 }])).toEqual(new Set([1]))
  })

  it('flow: long edges get waypoints and labels widen the gap', () => {
    const l = layoutDiagram(process)
    const skip = l.edges.find(e => e.from === 'n2' && e.to === 'n7')!
    expect(skip.via.length).toBe(skip.span - 1)
    expect(skip.span).toBeGreaterThan(1)
  })

  it('flow: barycentre ordering removes avoidable crossings', () => {
    // Two parallel chains given in a crossing order.
    const data = graph('flow', ['a', 'b', 'x', 'y', 'p', 'q'], [[0, 3], [1, 2], [3, 4], [2, 5]])
    const l = layoutDiagram(data)
    const y = Object.fromEntries(l.nodes.map(nd => [nd.id, nd.y]))
    expect(Math.sign(y.n0! - y.n1!)).toBe(Math.sign(y.n3! - y.n2!))
  })

  it('picks the direction that fits the viewport', () => {
    const chain = graph('flow', ['one', 'two', 'three', 'four', 'five', 'six'], [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]])
    expect(layoutDiagram(chain, { width: 1400, height: 300 }).axis).toBe('h')
    expect(layoutDiagram(chain, { width: 300, height: 1400 }).axis).toBe('v')
  })

  it('tree: children sit one level below their parent, centred under it', () => {
    const data = graph('tree', ['root', 'a', 'b', 'c'], [[0, 1], [0, 2], [0, 3]])
    const l = layoutDiagram(data, { width: 800, height: 800 })
    const [root, ...kids] = l.nodes
    expect(l.axis).toBe('v')
    for (const k of kids) expect(k.y).toBeGreaterThan(root!.y)
    expect(root!.x).toBeCloseTo((kids[0]!.x + kids[2]!.x) / 2, 0)
    expect(root!.root).toBe(true)
  })

  it('mindmap: root in the middle, branches on both sides', () => {
    const data = graph('mindmap', ['Topic', 'A', 'B', 'C', 'D', 'a1', 'b1', 'c1', 'd1'], [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [2, 6], [3, 7], [4, 8]])
    const l = layoutDiagram(data)
    const root = l.nodes[0]!
    expect(l.nodes.some(nd => nd.x < root.x)).toBe(true)
    expect(l.nodes.some(nd => nd.x > root.x)).toBe(true)
    expect(new Set(l.nodes.slice(1, 5).map(nd => nd.branch))).toEqual(new Set([0, 1, 2, 3]))
  })

  it('radial: each depth sits on its own ring around the root', () => {
    const data = graph('radial', ['core', 'a', 'b', 'c', 'a1', 'a2', 'b1'], [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [2, 6]])
    const l = layoutDiagram(data)
    const root = l.nodes[0]!
    const dist = (i: number) => Math.hypot(l.nodes[i]!.x - root.x, l.nodes[i]!.y - root.y)
    expect(dist(1)).toBeCloseTo(dist(2), 3)
    expect(dist(4)).toBeCloseTo(dist(6), 3)
    expect(dist(4)).toBeGreaterThan(dist(1))
    expect(l.edges[0]!.hub).toEqual({ x: root.x, y: root.y })
  })

  it('radial: a cycle is drawn as a clockwise loop with side inputs outside it', () => {
    const water = graph('radial', ['Solar energy', 'Evaporation', 'Condensation', 'Precipitation', 'Collection'],
      [[0, 1, 'heats water'], [1, 2, 'vapour rises'], [2, 3, 'clouds release'], [3, 4, 'falls to earth'], [4, 1, 'flows back']])
    const l = layoutDiagram(water)
    const [sun, evaporation, condensation, precipitation, collection] = l.nodes
    expect(overlaps(l)).toEqual([])
    expect(l.nodes.some(nd => nd.root)).toBe(false)
    expect(evaporation!.y).toBeLessThan(condensation!.y)
    expect(precipitation!.y).toBeGreaterThan(condensation!.y)
    expect(condensation!.x).toBeGreaterThan(precipitation!.x)
    expect(collection!.x).toBeLessThan(precipitation!.x)
    expect(sun!.y).toBeLessThan(evaporation!.y)
    expect(l.edges.map(e => e.via.length)).toEqual([0, 1, 1, 1, 1])
  })

  it('radial: a node linked to several steps of a cycle sits in the middle and no arrow runs through a node', () => {
    const loop: [number, number][] = [[1, 2], [2, 3], [3, 4], [4, 1]]
    for (const spokes of [[1, 2, 3, 4], [1, 4], [1, 3], [1, 2, 3]]) {
      const l = layoutDiagram(graph('radial', ['Year', 'Spring', 'Summer', 'Autumn', 'Winter'], [...spokes.map((b): [number, number] => [0, b]), ...loop]))
      const at = new Map(l.nodes.map(nd => [nd.id, nd]))
      const [hub, ...steps] = l.nodes
      expect(hub!.x).toBeCloseTo(steps.reduce((sum, nd) => sum + nd.x, 0) / 4)
      expect(hub!.y).toBeCloseTo(steps.reduce((sum, nd) => sum + nd.y, 0) / 4)
      expect(overlaps(l)).toEqual([])
      const through = l.edges.flatMap(e => {
        const g = edgeGeometry(at.get(e.from)!, at.get(e.to)!, { axis: l.axis, via: e.via, back: e.back, hub: e.hub })
        return l.nodes.filter(nd => nd.id !== e.from && nd.id !== e.to && Array.from({ length: 21 }, (_, k) => g.along(k / 20))
          .some(p => Math.abs(p.x - nd.x) < nd.w / 2 && Math.abs(p.y - nd.y) < nd.h / 2)).map(nd => `${e.from}>${e.to} through ${nd.id}`)
      })
      expect(through).toEqual([])
    }
  })

  it('flow: request and reply arrows run side by side and no label covers a node or another label', () => {
    const internet = graph('flow', ['Your Device', 'DNS (Address Book)', 'Internet Routers', 'Web Server'], [[0, 1, 'Asks for IP address'],
      [1, 0, 'Returns IP address'], [0, 2, 'Sends data packets'], [2, 3, 'Routes to destination'], [3, 2, 'Sends data back'], [2, 0, 'Delivers content']])
    for (const [w, h, axis] of [[860, 520, 'h'], [500, 620, 'v']] as const) {
      const l = layoutDiagram(internet, { width: w, height: h })
      expect(l.axis).toBe(axis)
      expect(l.edges.map(e => Math.sign(e.shift!))).toEqual([-1, 1, -1, -1, 1, 1])
      const at = new Map(l.nodes.map(nd => [nd.id, nd]))
      const widths = l.edges.map(e => estimate(e.label!) * 0.86 + 18)
      const spots = placeLabels(l.edges.map(e => edgeGeometry(at.get(e.from)!, at.get(e.to)!, { axis: l.axis, shift: e.shift })), widths, l.nodes, () => axis === 'v')
      const boxes = [...l.nodes, ...spots.map((p, i) => ({ ...p, w: widths[i]!, h: 21 }))]
      spots.forEach((p, i) => boxes.forEach(b => {
        if (b.x === p.x && b.y === p.y) return
        expect(Math.abs(b.x - p.x) >= (b.w + widths[i]!) / 2 || Math.abs(b.y - p.y) >= (b.h + 21) / 2).toBe(true)
      }))
    }
  })

  it('mirror flips x for right-to-left reading', () => {
    const l = layoutDiagram(process)
    const m = mirror(l)
    expect(m.nodes[0]!.x).toBeCloseTo(l.width - l.nodes[0]!.x)
    expect(overlaps(m)).toEqual([])
  })
})

describe('edge geometry', () => {
  const a = { x: 0, y: 0, w: 100, h: 40 }, b = { x: 300, y: 0, w: 100, h: 40 }
  it('leaves and enters through facing sides with the head at the target', () => {
    const g = edgeGeometry(a, b, { axis: 'h' })
    expect(g.d.startsWith('M50 0C')).toBe(true)
    expect(g.d.endsWith('250 0')).toBe(true)
    expect(g.head).toContain('L250 0L')
    expect(g.along(0.5).x).toBeCloseTo(150)
  })
  it('arcs back-edges above the row', () => {
    const g = edgeGeometry(b, a, { axis: 'h', back: true })
    expect(Math.min(...g.hull.map(p => p.y))).toBeLessThan(-20)
  })
  it('draws self-loops outside the node', () => {
    expect(selfLoop(a).hull.some(p => p.x > 50 || p.y < -20)).toBe(true)
  })
})
