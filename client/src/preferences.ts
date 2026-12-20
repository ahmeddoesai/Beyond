export type Lang = 'en' | 'ar'
export const scenes = [
  { id: 'ember', en: 'Ember Peak', ar: 'قمة الجمر', color: '#ffb079' },
  { id: 'ocean', en: 'Blue Hour', ar: 'الساعة الزرقاء', color: '#9dcaff' },
  { id: 'dune', en: 'Solar Dunes', ar: 'كثبان الشمس', color: '#ffb5a2' },
]
export type Preferences = {
  lang: Lang
  scene: number
  solid: boolean
  reduced: boolean
  contrast: boolean
}
export const prefKey = 'beyond.guest.preferences.v1'

export function parsePreferences(raw: string | null): Preferences {
  let settings
  try { settings = raw && JSON.parse(raw) } catch { /* use defaults */ }
  return {
    lang: settings?.lang === 'ar' ? 'ar' : 'en',
    scene: Number.isInteger(settings?.scene) && scenes[settings.scene] ? settings.scene : 0,
    solid: settings?.solid === true,
    reduced: settings?.reduced === true,
    contrast: settings?.contrast === true,
  }
}

export function loadPreferences() {
  try { return parsePreferences(localStorage.getItem(prefKey)) }
  catch { return parsePreferences(null) }
}
export type UpdatePreferences = (changes: Partial<Preferences>) => void
