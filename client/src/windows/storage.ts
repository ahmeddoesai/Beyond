import { WorkspaceRecord } from '@beyond/shared'
import { apps, decodeLayout, layoutKey, type AppId, type DesktopWindow } from './layout'

export interface Snapshot {
  record: WorkspaceRecord
  // Maximization is local presentation state, outside the shared schema.
  maximized: AppId[]
}

export function snapshot(windows: DesktopWindow[], version: number, accent: string, assistant: boolean): Snapshot {
  const dock = apps.filter(id => {
    if (id === 'assistant') return assistant || windows.some(w => w.id === id)
    if (id === 'help') return windows.some(w => w.id === id)
    return true
  })
  const record = WorkspaceRecord.parse({
    version,
    windows: windows.map(({ id, x, y, w, h, minimized }, z) => ({
      id, appId: id, x, y, w: Math.max(80,w), h: Math.max(80,h), z, minimized,
    })),
    theme: { mode:'dark', accent }, dock,
    camera: 'off', performance: 'balanced',
    gestures: { enabled: false, dominantHand:'right', sensitivity:0.5 },
  })
  return { record, maximized: windows.filter(w => w.maximized).map(w => w.id) }
}

export function unpack(data: unknown) {
  if (!data || typeof data !== 'object' || !('record' in data)) return
  const parsed = WorkspaceRecord.safeParse(data.record)
  if (!parsed.success) return
  const maximized = new Set('maximized' in data && Array.isArray(data.maximized) ? data.maximized : [])
  const entries = parsed.data.windows.sort((a,b) => a.z - b.z).flatMap(w => {
    const id = apps.find(app => app === w.appId && app === w.id)
    if (!id) return []
    return [{ id, x:w.x, y:w.y, w:w.w, h:w.h, minimized:w.minimized, maximized:maximized.has(id) }]
  })
  if (new Set(entries.map(w => w.id)).size !== entries.length) return
  return { version:parsed.data.version, windows:entries }
}

function transaction(value?: Snapshot): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('beyond-guest', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('workspace')
    req.onerror = req.onblocked = () => reject(new Error('Guest storage unavailable'))
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction('workspace', value ? 'readwrite' : 'readonly')
        const store = tx.objectStore('workspace')
        const op = value ? store.put(value, 'current') : store.get('current')
        tx.oncomplete = () => resolve(op.result)
        tx.onabort = () => reject(tx.error)
      } catch (error) {
        reject(error)
      } finally { db.close() }
    }
  })
}

// A synchronous snapshot covers reloads that interrupt an in-flight IDB transaction.
export async function loadLayout() {
  let raw: string | null = null
  try { raw = localStorage.getItem(layoutKey) } catch { /* try IndexedDB */ }
  let backup: ReturnType<typeof unpack>
  try { backup = unpack(JSON.parse(raw ?? 'null')) } catch { /* ignore corrupt cache */ }
  try {
    const stored = unpack(await transaction())
    if (stored && (!backup || stored.version >= backup.version)) return stored
  } catch { /* private browsing can block IDB */ }
  return backup ?? { version:0, windows:decodeLayout(raw) }
}

export async function saveLayout(data: Snapshot) {
  let cached = false
  try { localStorage.setItem(layoutKey, JSON.stringify(data)); cached = true } catch { /* IDB may still work */ }
  try { await transaction(data); return true } catch { return cached }
}
