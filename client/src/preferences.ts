export type Lang = 'en' | 'ar'
export const accents = [
  { en: 'Apricot', ar: 'مشمشي', color: '#ffb079' },
  { en: 'Sky', ar: 'سماوي', color: '#9dcaff' },
  { en: 'Mint', ar: 'نعناعي', color: '#96ebd6' },
]
export type Preferences = {
  lang: Lang
  accent: number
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
    accent: Number.isInteger(settings?.accent) && accents[settings.accent] ? settings.accent : 0,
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
