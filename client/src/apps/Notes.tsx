import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, List, Plus, Trash2 } from 'lucide-react'

import { changed, readNotebook, storageKey, type Note, type Notebook } from './notesStore'

const blank = (): Note => ({ title: '', body: '' })
const fresh = (): Notebook => ({ active: 0, notes: [blank()] })

function load() {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return { book: fresh(), saved: true }
    const book = readNotebook(raw)
    if (book) return { book, saved: true }
  } catch {
    // A private browser or damaged record should not block the editor.
  }
  return { book: fresh(), saved: false, readOnlyStorage: true }
}

export function Notes({ lang }: { lang: 'en' | 'ar' }) {
  const [data, setData] = useState(load)
  // Beyond AI can add notes while this window is open; show them straight away.
  useEffect(() => {
    const refresh = (event: Event) => {
      if ((event as CustomEvent<{ store?: string }>).detail?.store === 'notes') setData(load())
    }
    window.addEventListener(changed, refresh)
    return () => window.removeEventListener(changed, refresh)
  }, [])
  const { active, notes } = data.book
  const note = notes[active]!
  const [mode, setMode] = useState<'editor' | 'list' | 'confirm'>('editor')
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const ar = lang === 'ar'
  const t = (en: string, arabic: string) => ar ? arabic : en
  const list = mode === 'list'
  const createLabel = t('New note', 'ملاحظة جديدة')
  const deleteLabel = t('Delete note', 'حذف الملاحظة')
  const listLabel = list ? t('Back to note', 'العودة للملاحظة') : t('All notes', 'كل الملاحظات')

  function save(book: Notebook) {
    let saved = false
    if (!data.readOnlyStorage) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(book))
        saved = true
      } catch {
        // Keep the editable draft in memory, including when storage is full.
      }
    }
    setData({ book, saved, readOnlyStorage: data.readOnlyStorage })
  }

  function edit(change: Partial<Note>) {
    const updated = notes.slice()
    updated[active] = { ...note, ...change }
    save({ active, notes: updated })
  }

  function open(book: Notebook) {
    save(book)
    setMode('editor')
    requestAnimationFrame(() => titleRef.current?.focus())
  }

  function remove() {
    const remaining = notes.filter((_, i) => i !== active)
    open(remaining.length ? { active: Math.min(active, remaining.length - 1), notes: remaining } : fresh())
  }

  return (
    <section
      className="b-local b-notes" dir={ar ? 'rtl' : 'ltr'}
      onKeyDown={event => {
        if (event.key === 'Escape' && mode !== 'editor') {
          event.stopPropagation()
          setMode('editor')
        }
      }}
    >
      <div className="b-notes-inner">
        <div className="b-notes-toolbar">
          <button
            type="button" aria-label={listLabel} title={listLabel}
            onClick={() => setMode(list ? 'editor' : 'list')}
          >
            {list ? <ChevronLeft className="b-back" size={17} /> : <List size={17} />}
            {notes.length}
          </button>
          <span className="b-notes-saved" role="status">
            {data.saved && <><Check size={14} />{t('Saved locally', 'محفوظة محليًا')}</>}
          </span>
          <button
            type="button" aria-label={createLabel} title={createLabel}
            onClick={() => open({ active: 0, notes: [blank(), ...notes] })}
          >
            <Plus size={19} />
          </button>
          {!list && (
            <button
              type="button" className="b-notes-trash" aria-label={deleteLabel} title={deleteLabel}
              disabled={notes.length === 1 && !note.title && !note.body}
              onClick={() => setMode('confirm')}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
        {!data.saved && <div role="alert">{t('Not saved. Copy your text before closing.', 'لم يتم الحفظ. انسخ النص قبل الإغلاق.')}</div>}
        {list && (
          <div className="b-notes-list">
            {notes.map((n, i) => (
              <button key={i} type="button" aria-current={i === active} onClick={() => open({ notes, active: i })}>
                <strong dir="auto">{n.title.trim() || t('Untitled', 'بدون عنوان')}</strong>
                <span dir="auto">{n.body.trim() || t('Empty note', 'ملاحظة فارغة')}</span>
              </button>
            ))}
          </div>
        )}
        {mode === 'confirm' && (
          <div className="b-notes-confirm" role="group" aria-label={deleteLabel}>
            <strong>{t('Delete this note?', 'حذف هذه الملاحظة؟')}</strong>
            <span dir="auto">{note.title.trim() || note.body.trim() || t('Untitled', 'بدون عنوان')}</span>
            <div>
              <button type="button" autoFocus onClick={() => setMode('editor')}>{t('Cancel', 'إلغاء')}</button>
              <button type="button" className="b-notes-delete" onClick={remove}>{t('Delete', 'حذف')}</button>
            </div>
          </div>
        )}
        {mode === 'editor' && (
          <>
            <input
              ref={titleRef} type="text" className="b-notes-title" dir="auto"
              aria-label={t('Note title', 'عنوان الملاحظة')} placeholder={t('Untitled', 'بدون عنوان')}
              value={note.title} onChange={event => edit({ title: event.target.value })}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  bodyRef.current?.focus()
                }
              }}
            />
            <textarea
              ref={bodyRef} dir="auto" aria-label={t('Note body', 'نص الملاحظة')}
              placeholder={t('Start writing…', 'ابدأ الكتابة…')}
              value={note.body} onChange={event => edit({ body: event.target.value })}
            />
          </>
        )}
      </div>
    </section>
  )
}
