import { DEFAULT_WORD, tidyWord, wordProblem } from './ai/handsfree/word'

export type Lang = 'en' | 'ar'
export const scenes = [
  { id: 'ember', en: 'Ember Peak', ar: 'قمة الجمر', color: '#ffb079' },
  { id: 'ocean', en: 'Blue Hour', ar: 'الساعة الزرقاء', color: '#9dcaff' },
  { id: 'dune', en: 'Solar Dunes', ar: 'كثبان الشمس', color: '#ffb5a2' },
]
export type DockPosition = 'left' | 'right' | 'top' | 'bottom'
export type PerfMode = 'auto' | 'high' | 'balanced' | 'battery'
export const accents = ['#ffb079', '#9dcaff', '#90f7e1', '#c5a8ff', '#ff8fb1', '#ffe08a', '#7ee38f', '#ffffff']

export type Preferences = {
  lang: Lang
  /** Environment shown behind the windows. */
  scene: number
  solid: boolean
  reduced: boolean
  contrast: boolean
  /** Hex colour, or '' to follow the environment. */
  accent: string
  /** Glass: 0 clear .. 1 dark. */
  tint: number
  /** Glass blur in px. */
  blur: number
  /** Window corner radius in px. */
  radius: number
  /** How much windows turn towards you on the sides, 0..1. */
  curve: number
  /** 0 shows your room through the camera, 1 the full environment. */
  immersion: number
  /** Camera, passthrough and hands. On unless you turn it off. */
  camera: boolean
  showDock: boolean
  dock: DockPosition
  dockSize: number
  /** Apps kept in the dock, or null for the default set. */
  pinned: string[] | null
  clock: boolean
  /** Size of everything inside windows. */
  textSize: number
  twoHands: boolean
  sensitivity: number
  smoothing: number
  /** 1 puts the pointer on your fingertip; lower makes the screen edges easier to reach. */
  reach: number
  skeleton: boolean
  swipe: boolean
  perf: PerfMode
  sounds: boolean
  /** Hands-free questions after the wake word. Off until you turn it on. */
  voice: boolean
  /** What to say to ask one. */
  wakeWord: string
  /** Version of the hand tuning defaults; older saved tuning is replaced by the current defaults. */
  hv: number
}

export const defaults: Preferences = {
  lang: 'en', scene: 0, solid: false, reduced: false, contrast: false,
  accent: '', tint: 0.5, blur: 28, radius: 30, curve: 0.35, immersion: 0, camera: true,
  showDock: true, dock: 'left', dockSize: 54, pinned: null, clock: true, textSize: 1,
  twoHands: true, sensitivity: 0.5, smoothing: 0.6, reach: 1, skeleton: false, swipe: true,
  perf: 'auto', sounds: true, voice: false, wakeWord: DEFAULT_WORD, hv: 2,
}

export const prefKey = 'beyond.guest.preferences.v1'

const num = (value: unknown, low: number, high: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback
const bool = (value: unknown, fallback: boolean) => typeof value === 'boolean' ? value : fallback
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? value as T : fallback

export function parsePreferences(raw: string | null): Preferences {
  let s: Record<string, unknown> = {}
  try {
    const parsed: unknown = raw && JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) s = parsed as Record<string, unknown>
  } catch { /* use defaults */ }
  const d = defaults
  // Hand tuning saved before the tracker rebuild (hv 2) gets the new defaults.
  const tuned = s.hv === d.hv
  return {
    lang: s.lang === 'ar' ? 'ar' : 'en',
    scene: Number.isInteger(s.scene) && scenes[s.scene as number] ? s.scene as number : 0,
    solid: bool(s.solid, d.solid),
    reduced: bool(s.reduced, d.reduced),
    contrast: bool(s.contrast, d.contrast),
    accent: typeof s.accent === 'string' && /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : '',
    tint: num(s.tint, 0, 1, d.tint),
    blur: num(s.blur, 0, 48, d.blur),
    radius: num(s.radius, 14, 44, d.radius),
    curve: num(s.curve, 0, 1, d.curve),
    immersion: num(s.immersion, 0, 1, d.immersion),
    camera: bool(s.camera, d.camera),
    showDock: bool(s.showDock, d.showDock),
    dock: pick(s.dock, ['left', 'right', 'top', 'bottom'] as const, d.dock),
    dockSize: num(s.dockSize, 40, 72, d.dockSize),
    pinned: Array.isArray(s.pinned) && s.pinned.length <= 30 && s.pinned.every(id => typeof id === 'string' && /^[a-z]{2,20}$/.test(id))
      ? s.pinned as string[] : null,
    clock: bool(s.clock, d.clock),
    textSize: num(s.textSize, 0.85, 1.3, d.textSize),
    twoHands: bool(s.twoHands, d.twoHands),
    sensitivity: tuned ? num(s.sensitivity, 0, 1, d.sensitivity) : d.sensitivity,
    smoothing: tuned ? num(s.smoothing, 0, 1, d.smoothing) : d.smoothing,
    reach: tuned ? num(s.reach, 0.5, 1, d.reach) : d.reach,
    skeleton: bool(s.skeleton, d.skeleton),
    swipe: bool(s.swipe, d.swipe),
    perf: pick(s.perf, ['auto', 'high', 'balanced', 'battery'] as const, d.perf),
    sounds: bool(s.sounds, d.sounds),
    voice: bool(s.voice, d.voice),
    wakeWord: typeof s.wakeWord === 'string' && !wordProblem(s.wakeWord) ? tidyWord(s.wakeWord) : d.wakeWord,
    hv: d.hv,
  }
}

export function loadPreferences() {
  try { return parsePreferences(localStorage.getItem(prefKey)) }
  catch { return parsePreferences(null) }
}
export type UpdatePreferences = (changes: Partial<Preferences>) => void
