import { Box, CalendarDays, Calculator, CircleHelp, Gamepad2, Gem, ListTodo, NotebookPen, Palette, ScanEye, Settings2, Shapes, Sparkles, Timer, UsersRound, type LucideIcon } from 'lucide-react'
import type { AppId } from './windows'

export interface AppInfo {
  icon: LucideIcon
  en: string
  ar: string
  /** Icon gradient, top to bottom. */
  from: string
  to: string
}

export const registry: Record<AppId, AppInfo> = {
  notes: { icon: NotebookPen, en: 'Notes', ar: 'ملاحظات', from: '#ffd27a', to: '#e8771f' },
  calculator: { icon: Calculator, en: 'Calculator', ar: 'الحاسبة', from: '#b9adff', to: '#5d50c4' },
  timer: { icon: Timer, en: 'Timer', ar: 'المؤقّت', from: '#82dff0', to: '#1769a3' },
  calendar: { icon: CalendarDays, en: 'Calendar', ar: 'التقويم', from: '#ff9d92', to: '#cf2f3c' },
  reminders: { icon: ListTodo, en: 'Reminders', ar: 'التذكيرات', from: '#ffe680', to: '#e39a12' },
  whiteboard: { icon: Palette, en: 'Whiteboard', ar: 'السبورة', from: '#9af0ff', to: '#2f7fd8' },
  arcade: { icon: Gamepad2, en: 'Arcade', ar: 'الألعاب', from: '#ff9be8', to: '#7d3fd6' },
  studio: { icon: Shapes, en: 'Studio', ar: 'الاستوديو', from: '#7cecbd', to: '#117a5f' },
  assistant: { icon: Sparkles, en: 'Beyond AI', ar: 'بيوند الذكي', from: '#f3b6f0', to: '#7650d0' },
  viewer: { icon: Box, en: 'Creation', ar: 'إبداع', from: '#c9b8ff', to: '#5a46c8' },
  lens: { icon: ScanEye, en: 'Lens', ar: 'العدسة', from: '#c7f59a', to: '#3b9a5b' },
  community: { icon: UsersRound, en: 'Community', ar: 'المجتمع', from: '#ffb3d1', to: '#c2357c' },
  plans: { icon: Gem, en: 'Plans', ar: 'الخطط', from: '#ffe7a8', to: '#b8862b' },
  settings: { icon: Settings2, en: 'Settings', ar: 'الإعدادات', from: '#b4bfcb', to: '#4b5462' },
  help: { icon: CircleHelp, en: 'Help', ar: 'المساعدة', from: '#a6b3f7', to: '#3f558e' },
}
