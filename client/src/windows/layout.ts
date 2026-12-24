export const apps = ['notes', 'calculator', 'timer', 'calendar', 'reminders', 'whiteboard', 'arcade', 'studio', 'assistant', 'viewer', 'lens', 'community', 'plans', 'settings', 'help'] as const
export type AppId = typeof apps[number]
export type Rect = { x: number; y: number; w: number; h: number }
export type Size = Pick<Rect, 'w' | 'h'>
export type DesktopWindow = Rect & { id: AppId; minimized: boolean; maximized: boolean }
export const edges = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const
export type Handle = typeof edges[number] | 'move'

const initial: Record<AppId, Size> = {
  notes: { w: 520, h: 404 },
  calculator: { w: 342, h: 484 },
  timer: { w: 372, h: 354 },
  calendar: { w: 760, h: 560 },
  reminders: { w: 620, h: 520 },
  whiteboard: { w: 920, h: 620 },
  arcade: { w: 960, h: 640 },
  lens: { w: 900, h: 620 },
  viewer: { w: 860, h: 620 },
  community: { w: 880, h: 620 },
  plans: { w: 880, h: 600 },
  studio: { w: 464, h: 570 },
  settings: { w: 660, h: 560 },
  help: { w: 480, h: 460 },
  assistant: { w: 448, h: 540 },
}

const minWidth = 280
const minHeight = 296
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

// Clamp for display only. Changing orientation should not overwrite a desktop layout.
export function fit(rect: Rect, size: Size): Rect {
  const w = clamp(rect.w, minWidth, size.w)
  const h = clamp(rect.h, minHeight, size.h)
  return { x: clamp(rect.x, 0, size.w - w), y: clamp(rect.y, 0, size.h - h), w, h }
}

export function adjust(start: Rect, size: Size, handle: Handle, dx: number, dy: number): Rect {
  const { x, y, w, h } = start
  if (handle === 'move') return fit({ x: x + dx, y: y + dy, w, h }, size)

  const left = handle.includes('w') ? clamp(x + dx, 0, x + w - Math.min(w, minWidth)) : x
  const top = handle.includes('n') ? clamp(y + dy, 0, y + h - Math.min(h, minHeight)) : y
  const right = handle.includes('e') ? clamp(x + w + dx, x + minWidth, size.w) : x + w
  const bottom = handle.includes('s') ? clamp(y + h + dy, y + minHeight, size.h) : y + h
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** Scale a window about its centre (two-hand pinch), following the hands' midpoint by (dx, dy). */
export function scaleRect(start: Rect, size: Size, scale: number, dx: number, dy: number): Rect {
  const k = clamp(scale, 0.3, 4)
  const w = clamp(Math.round(start.w * k), minWidth, Math.max(minWidth, size.w))
  const h = clamp(Math.round(start.h * k), minHeight, Math.max(minHeight, size.h))
  const cx = start.x + start.w / 2 + dx
  const cy = start.y + start.h / 2 + dy
  return fit({ x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h }, size)
}

const spots: [number, number][] = [[0, 0], [-0.78, 0.08], [0.78, 0.08], [-0.38, -0.3], [0.38, -0.3], [0, 0.3]]

/** Tidy the open windows: a grid, a cascade, or the front window large with the rest tucked away. */
export function arrange(ids: AppId[], layout: 'grid' | 'cascade' | 'focus', size: Size): { id: AppId; rect: Rect; minimize?: boolean }[] {
  const n = ids.length
  if (!n) return []
  const gap = 18
  if (layout === 'focus') {
    const w = Math.round(size.w * 0.72), h = Math.round(size.h * 0.86)
    return ids.map((id, i) => i === n - 1
      ? { id, rect: fit({ x: Math.round((size.w - w) / 2), y: Math.round((size.h - h) / 2), w, h }, size) }
      : { id, rect: fit({ x: 0, y: 0, w: initial[id].w, h: initial[id].h }, size), minimize: true })
  }
  if (layout === 'cascade') {
    return ids.map((id, i) => {
      const w = Math.min(initial[id].w, size.w - 40), h = Math.min(initial[id].h, size.h - 40)
      return { id, rect: fit({ x: 40 + i * 44, y: 20 + i * 36, w, h }, size) }
    })
  }
  const cols = Math.ceil(Math.sqrt(n * size.w / Math.max(1, size.h) / 1.4))
  const rows = Math.ceil(n / cols)
  const w = Math.floor((size.w - gap * (cols + 1)) / cols), h = Math.floor((size.h - gap * (rows + 1) - 40 * rows) / rows)
  return ids.map((id, i) => ({
    id, rect: fit({ x: gap + (i % cols) * (w + gap), y: gap + Math.floor(i / cols) * (h + gap + 40), w, h }, size),
  }))
}

const gutter = 16
/** A wide window may shrink to this to sit beside others; below it, overlapping reads better. */
const besideWidth = 440

/** The free strip beside `others` (the wider side), if a window that wants `w` is still usable there. */
function beside(others: Rect[], w: number, size: Size) {
  const left = Math.min(...others.map(o => o.x)), right = Math.max(...others.map(o => o.x + o.w))
  const room = Math.max(left, size.w - right) - gutter * 2
  if (!others.length || room < Math.min(w, besideWidth)) return null
  const width = Math.min(w, room)
  return { x: size.w - right >= left ? right + gutter : left - gutter - width, w: width }
}

function createWindow(id: AppId, size: Size, windows: DesktopWindow[]): DesktopWindow {
  const w = Math.min(initial[id].w, Math.max(minWidth, size.w - 24))
  const h = Math.min(initial[id].h, Math.max(minHeight, size.h - 24))
  const middle = Math.round((size.h - h) / 2)
  const visible = windows.filter(win => !win.minimized && !win.maximized).map(win => ({ id: win.id, ...fit(win, size) }))
  // An answer and its picture are read together, so each leaves the other its side of the screen.
  const partner = id === 'assistant' ? 'viewer' : id === 'viewer' ? 'assistant' : null
  const spot = beside(visible, w, size) ?? beside(visible.filter(win => win.id === partner), w, size)
  if (spot) return { id, ...fit({ ...spot, y: middle, h }, size), minimized: false, maximized: false }
  if (partner && !visible.length) {
    const pair = Math.min(initial.assistant.w + gutter + initial.viewer.w, size.w - gutter * 2)
    if (pair >= initial.assistant.w + gutter + besideWidth) {
      const start = Math.round((size.w - pair) / 2)
      const rect = id === 'assistant' ? { x: start, w } : { x: start + initial.assistant.w + gutter, w: pair - initial.assistant.w - gutter }
      return { id, ...fit({ ...rect, y: middle, h }, size), minimized: false, maximized: false }
    }
  }
  // Fan new windows out around you: centre, then left and right, then higher, like panes in a room.
  const [fx, fy] = spots[windows.length % spots.length]
  const x = Math.round((size.w - w) / 2 * (1 + fx))
  const y = Math.round((size.h - h) / 2 * (1 + fy))
  return { id, ...fit({ x, y, w, h }, size), minimized: false, maximized: false }
}

export function front(windows: DesktopWindow[]) {
  return windows.filter(item => !item.minimized).at(-1)?.id
}

export type LayoutAction =
  | { type: 'open' | 'toggle'; id: AppId; size: Size }
  | { type: 'focus' | 'close' | 'minimize' | 'maximize'; id: AppId }
  | { type: 'place'; id: AppId; rect: Rect }

// Array order encodes stacking. Maximizing always preserves the last floating bounds.
export function update(windows: DesktopWindow[], action: LayoutAction): DesktopWindow[] {
  const { id } = action
  const item = windows.find(win => win.id === id)
  if (!item) {
    if (action.type !== 'open' && action.type !== 'toggle') return windows
    return [...windows, createWindow(id, action.size, windows)]
  }
  const rest = windows.filter(win => win.id !== id)
  if (action.type === 'close') return rest
  if (action.type === 'place') {
    return windows.map(win => win.id === id ? { ...win, ...action.rect } : win)
  }
  const active = front(windows) === id
  if (action.type === 'minimize' || (action.type === 'toggle' && active)) {
    return [...rest, { ...item, minimized: true }]
  }
  if (action.type === 'focus' && (active || item.minimized)) return windows
  const maximized = action.type === 'maximize' ? !item.maximized : item.maximized
  return [...rest, { ...item, minimized: false, maximized }]
}

export const layoutKey = 'beyond.guest.windows.v1'

export function decodeLayout(raw: string | null): DesktopWindow[] {
  if (!raw) return []
  try {
    const saved: unknown = JSON.parse(raw)
    if (!Array.isArray(saved) || saved.length > apps.length) return []
    const result: DesktopWindow[] = []
    for (const item of saved) {
      if (!item || !apps.includes(item.id) || result.some(win => win.id === item.id)) continue
      const { id, minimized, maximized, x, y, w, h } = item
      if (typeof minimized !== 'boolean' || typeof maximized !== 'boolean') continue
      if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue
      result.push({ id, minimized, maximized, x, y, w, h })
    }
    return result
  } catch {
    return []
  }
}
