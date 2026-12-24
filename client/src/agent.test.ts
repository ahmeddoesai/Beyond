import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Action, Artifact } from '@beyond/shared'
import { perform, type Shell } from './agent'
import { arrange, type DesktopWindow } from './windows/layout'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v) },
})
vi.stubGlobal('window', { dispatchEvent: vi.fn() })
vi.stubGlobal('CustomEvent', class { constructor(public type: string) {} })

const act = (type: string, payload: object) => ({ id: 'a1', type, confirmationRequired: false, payload }) as Action
const win = (id: DesktopWindow['id'], minimized = false): DesktopWindow => ({ id, x: 0, y: 0, w: 400, h: 300, minimized, maximized: false })

function shell(windows: DesktopWindow[] = []): Shell & { calls: string[] } {
  const calls: string[] = []
  return {
    calls, lang: 'en', size: () => ({ w: 1200, h: 800 }),
    manager: {
      windows,
      open: id => calls.push('open:' + id), close: id => calls.push('close:' + id), focus: id => calls.push('focus:' + id),
      minimize: id => calls.push('min:' + id), place: id => calls.push('place:' + id),
    },
    update: changes => calls.push('update:' + JSON.stringify(changes)),
    openArtifact: a => calls.push('artifact:' + a.id),
  }
}

beforeEach(() => store.clear())

describe('perform', () => {
  it('opens known apps and refuses unknown ones', () => {
    const s = shell()
    expect(perform(act('open_app', { appId: 'notes' }), [], s).ok).toBe(true)
    expect(perform(act('open_app', { appId: 'browser' }), [], s).ok).toBe(false)
    expect(s.calls).toEqual(['open:notes'])
  })

  it('only closes or moves windows that are open', () => {
    const s = shell([win('notes')])
    expect(perform(act('close_window', { windowId: 'timer' }), [], s).ok).toBe(false)
    expect(perform(act('move_window', { windowId: 'notes', x: 10, y: 20 }), [], s).ok).toBe(true)
    expect(perform(act('close_window', { windowId: 'notes' }), [], s).ok).toBe(true)
    expect(s.calls).toEqual(['place:notes', 'close:notes'])
  })

  it('writes notes through the store and opens Notes', () => {
    const s = shell()
    expect(perform(act('create_note', { title: 'Plan', body: 'Study at 6' }), [], s).ok).toBe(true)
    expect(JSON.parse(store.get('beyond.notes.v1')!).notes.at(-1)).toEqual({ title: 'Plan', body: 'Study at 6' })
    expect(s.calls).toContain('open:notes')
  })

  it('keeps camera-only mode free of backgrounds', () => {
    const s = shell()
    s.cameraOnly = true
    expect(perform(act('set_environment', { scene: 'dune', immersion: 1 }), [], s).ok).toBe(false)
    expect(s.calls).toEqual([])
  })

  it('changes preferences for environment and dock', () => {
    const s = shell()
    perform(act('set_environment', { scene: 'dune', immersion: 0.5 }), [], s)
    perform(act('set_dock', { position: 'top' }), [], s)
    expect(s.calls).toEqual(['update:{"scene":2,"immersion":0.5}', 'update:{"dock":"top"}'])
  })

  it('says honestly when an app it needs is missing', () => {
    const r = perform(act('add_reminder', { title: 'Call Sara' }), [], shell())
    expect(r).toEqual({ ok: false, message: "Reminders aren't available yet" })
  })

  it('shows artifacts from the same reply only', () => {
    const s = shell()
    const artifact = { kind: 'diagram', id: 'd1', title: 'Flow' } as Artifact
    expect(perform(act('show_artifact', { artifactId: 'd1' }), [artifact], s).ok).toBe(true)
    expect(perform(act('show_artifact', { artifactId: 'nope' }), [artifact], s).ok).toBe(false)
    expect(s.calls).toEqual(['artifact:d1'])
  })

  it('arranges visible windows', () => {
    const s = shell([win('notes'), win('timer'), win('calculator', true)])
    expect(perform(act('arrange_windows', { layout: 'grid' }), [], s).ok).toBe(true)
    expect(s.calls).toEqual(['place:notes', 'place:timer'])
  })
})

describe('arrange', () => {
  it('tiles without overlap and keeps windows on screen', () => {
    const rects = arrange(['notes', 'timer', 'calculator', 'studio'], 'grid', { w: 1200, h: 800 }).map(r => r.rect)
    for (const r of rects) expect(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1200 && r.y + r.h <= 800).toBe(true)
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i], rects[j]]
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
    }
  })

  it('focus keeps the front window and tucks the rest away', () => {
    const out = arrange(['notes', 'timer'], 'focus', { w: 1200, h: 800 })
    expect(out.map(o => !!o.minimize)).toEqual([true, false])
  })
})
