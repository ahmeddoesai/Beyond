import type { Action, Artifact } from '@beyond/shared'
import { apps, arrange, fit, type AppId, type Size } from './windows/layout'
import type { WindowManager } from './windows/useWindows'
import { scenes, type UpdatePreferences } from './preferences'
import { addNote } from './apps/notesStore'
import { startTimer } from './apps/timerBus'

export interface ActResult { ok: boolean; message: string }
type Result = { ok: true } | { ok: false; error: string }

/** What Beyond AI may drive. Optional hooks are filled in as their apps are present. */
export interface Shell {
  cameraOnly?: boolean
  lang: 'en' | 'ar'
  manager: Pick<WindowManager, 'windows' | 'open' | 'close' | 'focus' | 'minimize' | 'place'>
  update: UpdatePreferences
  size: () => Size
  openArtifact: (artifact: Artifact) => void
  addReminder?: (input: { title: string; due?: string; note?: string }) => Result
  addEvent?: (input: { title: string; date: string; time?: string; durationMin?: number }) => Result
  startGame?: (game: string) => void
  saveArtifact?: (artifact: Artifact) => Result
}

const isApp = (id: string): id is AppId => (apps as readonly string[]).includes(id)

/**
 * Carry out one allowlisted action from Beyond AI. The caller has already asked the person to
 * approve anything `requiresConfirmation` flags; this only maps actions onto the workspace.
 */
export function perform(action: Action, artifacts: Artifact[], shell: Shell): ActResult {
  const t = (en: string, ar: string) => shell.lang === 'ar' ? ar : en
  const ok = (en: string, ar: string): ActResult => ({ ok: true, message: t(en, ar) })
  const fail = (en: string, ar: string): ActResult => ({ ok: false, message: t(en, ar) })
  const { manager } = shell
  const open = (id: string) => isApp(id) && manager.windows.some(w => w.id === id)
  const from = (r: Result, en: string, ar: string) => r.ok ? ok(en, ar) : fail(`Couldn't do that: ${r.error}`, `تعذّر ذلك: ${r.error}`)

  switch (action.type) {
    case 'open_app': {
      const id = action.payload.appId
      if (!isApp(id)) return fail(`There's no app called ${id}`, `لا يوجد تطبيق باسم ${id}`)
      manager.open(id)
      return ok(`Opened ${id}`, `فُتح ${id}`)
    }
    case 'close_window': {
      const id = action.payload.windowId
      if (!open(id)) return fail(`${id} isn't open`, `${id} غير مفتوح`)
      manager.close(id as AppId)
      return ok(`Closed ${id}`, `أُغلق ${id}`)
    }
    case 'move_window': {
      const { windowId: id, x, y, w, h } = action.payload
      const win = manager.windows.find(item => item.id === id)
      if (!win) return fail(`${id} isn't open`, `${id} غير مفتوح`)
      manager.place(win.id, fit({ x, y, w: w ?? win.w, h: h ?? win.h }, shell.size()))
      return ok(`Moved ${id}`, `نُقل ${id}`)
    }
    case 'arrange_windows': {
      const ids = manager.windows.filter(w => !w.minimized).map(w => w.id)
      if (!ids.length) return fail('No windows are open', 'لا توجد نوافذ مفتوحة')
      for (const { id, rect, minimize } of arrange(ids, action.payload.layout, shell.size())) {
        manager.place(id, rect)
        if (minimize) manager.minimize(id)
      }
      return ok('Arranged the windows', 'رُتّبت النوافذ')
    }
    case 'set_theme': {
      if (action.payload.accent) shell.update({ accent: action.payload.accent })
      return ok('Changed the accent colour', 'تغيّر لون التمييز')
    }
    case 'create_note': {
      const result = addNote(action.payload.title, action.payload.body)
      if (result.ok) manager.open('notes')
      return from(result, 'Saved a note', 'حُفظت ملاحظة')
    }
    case 'add_reminder':
      return shell.addReminder ? from(shell.addReminder(action.payload), 'Added a reminder', 'أُضيف تذكير')
        : fail('Reminders aren\'t available yet', 'التذكيرات غير متاحة بعد')
    case 'add_event':
      return shell.addEvent ? from(shell.addEvent(action.payload), 'Added to your calendar', 'أُضيف إلى التقويم')
        : fail('The calendar isn\'t available yet', 'التقويم غير متاح بعد')
    case 'set_timer': {
      startTimer(action.payload.minutes, action.payload.label)
      manager.open('timer')
      return ok(`Timer set for ${action.payload.minutes} min`, `ضُبط المؤقت على ${action.payload.minutes} دقيقة`)
    }
    case 'start_game':
      if (!shell.startGame) return fail('The arcade isn\'t available yet', 'الألعاب غير متاحة بعد')
      shell.startGame(action.payload.game)
      return ok('Started the game', 'بدأت اللعبة')
    case 'set_environment': {
      if (shell.cameraOnly) return fail('Backgrounds are available in standard mode.', 'الخلفيات متاحة في الوضع العادي.')
      const { scene, immersion } = action.payload
      const index = scene ? scenes.findIndex(s => s.id === scene) : -1
      shell.update({ ...(index >= 0 ? { scene: index } : {}), ...(immersion !== undefined ? { immersion } : {}) })
      return ok('Changed the environment', 'تغيّرت البيئة')
    }
    case 'set_dock':
      shell.update({ dock: action.payload.position })
      return ok(`Moved the dock to the ${action.payload.position}`, 'نُقل الشريط')
    case 'show_artifact':
    case 'save_artifact': {
      const artifact = artifacts.find(a => a.id === action.payload.artifactId)
      if (!artifact) return fail('That creation is missing', 'هذا العمل غير موجود')
      if (action.type === 'show_artifact') { shell.openArtifact(artifact); return ok(`Opened ${artifact.title}`, `فُتح ${artifact.title}`) }
      return shell.saveArtifact ? from(shell.saveArtifact(artifact), `Saved ${artifact.title}`, `حُفظ ${artifact.title}`)
        : fail('Saving isn\'t available yet', 'الحفظ غير متاح بعد')
    }
  }
}
