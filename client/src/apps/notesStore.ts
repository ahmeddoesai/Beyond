/** Notes storage shared by the Notes app and Beyond AI, which can write notes while Notes is closed. */
export type Note = { title: string; body: string }
export type Notebook = { active: number; notes: Note[] }

export const storageKey = 'beyond.notes.v1'
export const changed = 'beyond:data-changed'
const MAX_NOTES = 500

export function readNotebook(raw: string | null): Notebook | null {
  try {
    if (!raw) return null
    const book: unknown = JSON.parse(raw)
    if (!book || typeof book !== 'object') return null
    const { active, notes } = book as Partial<Notebook>
    if (Array.isArray(notes) && Number.isInteger(active) && notes[active as number] &&
        notes.every(n => typeof n?.title === 'string' && typeof n?.body === 'string')) {
      return { active: active as number, notes }
    }
  } catch { /* damaged record */ }
  return null
}

/** Append a note and make it the open one. */
export function addNote(title: string, body: string): { ok: true } | { ok: false; error: string } {
  let book: Notebook | null = null
  try { book = readNotebook(localStorage.getItem(storageKey)) } catch { return { ok: false, error: 'storage unavailable' } }
  const notes = book ? book.notes.filter(n => n.title || n.body) : []
  if (notes.length >= MAX_NOTES) return { ok: false, error: 'too many notes' }
  const next: Notebook = { notes: [...notes, { title: title.slice(0, 120), body: body.slice(0, 10_000) }], active: notes.length }
  try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { return { ok: false, error: 'storage full' } }
  window.dispatchEvent(new CustomEvent(changed, { detail: { store: 'notes' } }))
  return { ok: true }
}
