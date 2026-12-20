import { Action, Artifact, requiresConfirmation, type ChatRequest } from '@beyond/shared'
import type { ActResult } from './types'

export type StepStatus = 'queued' | 'waiting' | 'running' | 'done' | 'failed' | 'skipped' | 'stopped'
export interface Step { action: Action; status: StepStatus; message?: string }

export interface RunOptions {
  act: (action: Action) => Promise<ActResult>
  /** Resolves true (Approve) or false (Skip). Must resolve false once `signal` aborts. */
  approve: (index: number, signal: AbortSignal) => Promise<boolean>
  onChange: (steps: Step[]) => void
  signal: AbortSignal
  /** Pause before each step so people can follow along. */
  pace?: number
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise(resolve => {
    const done = () => { clearTimeout(id); signal.removeEventListener('abort', done); resolve() }
    const id = setTimeout(done, ms)
    signal.addEventListener('abort', done)
  })
}

/**
 * Perform the actions one at a time, live. Sensitive ones wait for Approve/Skip; aborting
 * `signal` (Stop) marks everything not yet finished as stopped. A failed step does not stop the rest.
 */
export async function runSteps(actions: readonly Action[], o: RunOptions): Promise<Step[]> {
  const steps: Step[] = actions.map(action => ({ action, status: 'queued' }))
  const set = (i: number, patch: Partial<Step>) => {
    steps[i] = { ...steps[i]!, ...patch }
    o.onChange([...steps])
  }
  o.onChange([...steps])
  for (const [i, { action }] of steps.entries()) {
    if (o.signal.aborted) break
    if (requiresConfirmation(action)) {
      set(i, { status: 'waiting' })
      const approved = await o.approve(i, o.signal)
      if (o.signal.aborted) break
      if (!approved) { set(i, { status: 'skipped' }); continue }
    }
    set(i, { status: 'running' })
    await sleep(o.pace ?? 350, o.signal)
    if (o.signal.aborted) break
    let result: ActResult
    try { result = await o.act(action) }
    catch (error) { result = { ok: false, message: error instanceof Error ? error.message : '' } }
    set(i, { status: result.ok ? 'done' : 'failed', message: result.message })
  }
  for (const [i, step] of steps.entries()) {
    if (step.status === 'queued' || step.status === 'waiting' || step.status === 'running') set(i, { status: 'stopped' })
  }
  return steps
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  text: string
  steps?: Step[]
  artifacts?: Artifact[]
  engine?: string
  /** A friendly error instead of a reply; never sent back to the model. */
  error?: boolean
  /** The user attached a camera frame. The picture itself is never stored. */
  image?: boolean
}

export const HISTORY_KEY = 'beyond.ai.chat.v1'
const KEEP = 20
const CONTEXT = 12
const FINISHED = new Set<string>(['done', 'failed', 'skipped', 'stopped'])

function parseMessage(value: unknown): Message | null {
  if (!value || typeof value !== 'object') return null
  const m = value as Record<string, unknown>
  if (typeof m.id !== 'string' || m.id.length > 64 || (m.role !== 'user' && m.role !== 'assistant') || typeof m.text !== 'string' || m.text.length > 20_000) return null
  const message: Message = { id: m.id, role: m.role, text: m.text }
  const artifacts = Artifact.array().max(3).safeParse(m.artifacts)
  if (artifacts.success) message.artifacts = artifacts.data
  if (Array.isArray(m.steps)) {
    message.steps = m.steps.slice(0, 10).flatMap((s: unknown) => {
      const step = s && typeof s === 'object' ? s as Record<string, unknown> : {}
      const action = Action.safeParse(step.action)
      if (!action.success) return []
      // A reload interrupts whatever was running or waiting.
      const status = typeof step.status === 'string' && FINISHED.has(step.status) ? step.status as StepStatus : 'stopped'
      return [{ action: action.data, status, ...(typeof step.message === 'string' ? { message: step.message.slice(0, 300) } : {}) }]
    })
  }
  if (typeof m.engine === 'string') message.engine = m.engine.slice(0, 60)
  if (m.error === true) message.error = true
  if (m.image === true) message.image = true
  return message
}

/** Restore this tab's conversation, dropping anything malformed or tampered with. */
export function loadHistory(storage: Pick<Storage, 'getItem'> = sessionStorage): Message[] {
  try {
    const raw: unknown = JSON.parse(storage.getItem(HISTORY_KEY) ?? '[]')
    return Array.isArray(raw) ? raw.slice(-KEEP).flatMap(m => parseMessage(m) ?? []) : []
  } catch { return [] }
}

export function saveHistory(messages: readonly Message[], storage: Pick<Storage, 'setItem'> = sessionStorage): void {
  try { storage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-KEEP))) } catch { /* private mode or full: the chat still works */ }
}

/** The last turns as model context: no errors, no empty replies, each within the 4 000-character limit. */
export function toChatMessages(messages: readonly Message[]): ChatRequest['messages'] {
  return messages.filter(m => !m.error && m.text.trim()).slice(-CONTEXT).map(m => ({ role: m.role, content: m.text.trim().slice(0, 4_000) }))
}
