import type { Artifact } from '@beyond/shared'
import { readProjects, validateProject } from './content'

const key = 'beyond.projects.v1'
const LIMIT = 50

/** Save a diagram or mini-app from Beyond AI into the Studio library (the same store Studio uses). */
export function saveToStudio(artifact: Artifact): { ok: true } | { ok: false; error: string } {
  if (artifact.kind !== 'diagram' && artifact.kind !== 'mini_app') return { ok: false, error: 'Studio keeps diagrams and mini-apps' }
  try {
    const items = readProjects(localStorage.getItem(key)).filter(p => p.id !== artifact.id)
    if (items.length >= LIMIT) return { ok: false, error: 'the Studio library is full' }
    localStorage.setItem(key, JSON.stringify([validateProject(artifact), ...items]))
    return { ok: true }
  } catch {
    return { ok: false, error: 'storage unavailable' }
  }
}
