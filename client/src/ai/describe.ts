import type { Action, Artifact } from '@beyond/shared'
import type { Lang } from './types'

const APPS: Record<string, [string, string]> = {
  notes: ['Notes', 'الملاحظات'], calculator: ['Calculator', 'الحاسبة'], timer: ['Timer', 'المؤقّت'], studio: ['Studio', 'الاستوديو'],
  assistant: ['Assistant', 'المساعد'], ai: ['Beyond AI', 'Beyond AI'], settings: ['Settings', 'الإعدادات'], help: ['Help', 'المساعدة'],
  calendar: ['Calendar', 'التقويم'], reminders: ['Reminders', 'التذكيرات'], whiteboard: ['Whiteboard', 'السبورة'],
  arcade: ['Arcade', 'الألعاب'], community: ['Community', 'المجتمع'], camera: ['Camera', 'الكاميرا'], gallery: ['Gallery', 'المعرض'],
}
const GAMES = { pong: ['Ping Pong', 'كرة الطاولة'], basketball: ['Air Basketball', 'كرة السلة الهوائية'], bubbles: ['Bubble Pop', 'فرقعة الفقاعات'], hockey: ['Air Hockey', 'الهوكي الهوائي'] } as const
const SCENES = { ember: ['Ember Peak', 'قمة الجمر'], ocean: ['Blue Hour', 'الساعة الزرقاء'], dune: ['Solar Dunes', 'كثبان الشمس'] } as const
const SIDES = { left: ['left', 'اليسار'], right: ['right', 'اليمين'], top: ['top', 'الأعلى'], bottom: ['bottom', 'الأسفل'] } as const
const LAYOUTS = { grid: ['in a grid', 'في شبكة'], cascade: ['in a cascade', 'بشكل متتالٍ'], focus: ['around the focused one', 'حول النافذة النشطة'] } as const
const MODES = { light: ['light', 'الفاتح'], dark: ['dark', 'الداكن'], system: ['system', 'حسب النظام'] } as const

/** "my_app" → "My app" for ids we don't know yet. */
const humanize = (id: string) => (id.charAt(0).toUpperCase() + id.slice(1)).replace(/[_-]+/g, ' ')

export function appName(id: string, lang: Lang): string {
  const name = APPS[id]
  return name ? name[lang === 'ar' ? 1 : 0] : humanize(id)
}

function date(value: string, lang: Lang, withTime: boolean): string {
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return d.toLocaleString(lang, withTime ? { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' })
}

/** A short, human label for a step, e.g. "Open Notes". Also good as the AI cursor's bubble text. */
export function describeAction(action: Action, lang: Lang, artifacts: readonly Artifact[] = []): string {
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const pick = (pair: readonly [string, string]) => pair[ar ? 1 : 0]
  const titled = (id: string) => artifacts.find(a => a.id === id)?.title ?? t('the result', 'النتيجة')
  switch (action.type) {
    case 'open_app': return t(`Open ${appName(action.payload.appId, lang)}`, `فتح ${appName(action.payload.appId, lang)}`)
    case 'close_window': return t(`Close ${appName(action.payload.windowId, lang)}`, `إغلاق ${appName(action.payload.windowId, lang)}`)
    case 'move_window': return t(`Move ${appName(action.payload.windowId, lang)}`, `تحريك ${appName(action.payload.windowId, lang)}`)
    case 'arrange_windows': return t(`Arrange windows ${pick(LAYOUTS[action.payload.layout])}`, `ترتيب النوافذ ${pick(LAYOUTS[action.payload.layout])}`)
    case 'set_theme': {
      const { mode, accent } = action.payload
      if (mode && accent) return t(`Use ${pick(MODES[mode])} mode with accent ${accent}`, `استخدام الوضع ${pick(MODES[mode])} مع اللون ${accent}`)
      if (mode) return t(`Switch to ${pick(MODES[mode])} mode`, `التبديل إلى الوضع ${pick(MODES[mode])}`)
      return t(`Change the accent to ${accent ?? ''}`.trim(), `تغيير لون التمييز ${accent ?? ''}`.trim())
    }
    case 'create_note': return t(`Create note “${action.payload.title}”`, `إنشاء ملاحظة «${action.payload.title}»`)
    case 'add_reminder': {
      const { title, due } = action.payload
      return due ? t(`Remind me “${title}” · ${date(due, lang, true)}`, `تذكير «${title}» · ${date(due, lang, true)}`) : t(`Remind me “${title}”`, `تذكير «${title}»`)
    }
    case 'add_event': {
      const { title, date: day, time } = action.payload
      const when = date(time ? `${day}T${time}` : `${day}T12:00`, lang, Boolean(time))
      return t(`Add “${title}” to Calendar · ${when}`, `إضافة «${title}» إلى التقويم · ${when}`)
    }
    case 'set_timer': {
      const n = Number(action.payload.minutes.toFixed(1)).toLocaleString(lang)
      const label = action.payload.label ? ` · ${action.payload.label}` : ''
      return t(`Start a ${n}-minute timer${label}`, `تشغيل مؤقّت لمدة ${n} دقيقة${label}`)
    }
    case 'start_game': return t(`Start ${pick(GAMES[action.payload.game])}`, `بدء لعبة ${pick(GAMES[action.payload.game])}`)
    case 'set_environment': {
      const { scene, immersion } = action.payload
      const level = immersion === undefined ? '' : ` · ${Math.round(immersion * 100).toLocaleString(lang)}%`
      return scene ? t(`Go to ${pick(SCENES[scene])}${level}`, `الانتقال إلى ${pick(SCENES[scene])}${level}`) : t(`Set immersion${level}`, `ضبط الانغماس${level}`)
    }
    case 'set_dock': return t(`Move the dock to the ${pick(SIDES[action.payload.position])}`, `نقل شريط التطبيقات إلى ${pick(SIDES[action.payload.position])}`)
    case 'show_artifact': return t(`Show “${titled(action.payload.artifactId)}”`, `عرض «${titled(action.payload.artifactId)}»`)
    case 'save_artifact': return t(`Save “${titled(action.payload.artifactId)}”`, `حفظ «${titled(action.payload.artifactId)}»`)
  }
}
