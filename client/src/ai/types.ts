import type { Action, Artifact, ChatRequest } from '@beyond/shared'

export type Lang = 'en' | 'ar'

/** What the shell reports after performing one AI action. `message` is shown to the user as is. */
export interface ActResult { ok: boolean; message: string }

export type WorkspaceContext = NonNullable<ChatRequest['context']>

/** A question asked hands-free. Aborting `signal` cancels it; only the first `done` counts. */
export interface SpokenQuestion {
  text: string
  signal: AbortSignal
  done: (outcome: 'answered' | 'failed' | 'stopped') => void
}

export interface BeyondAIProps {
  cameraOnly: boolean
  active: boolean
  lang: Lang
  /** The live passthrough camera, or null when it is off. */
  video: HTMLVideoElement | null
  /** Perform one validated action inside Beyond (the shell flies the AI cursor first). Never throws on purpose. */
  act: (action: Action, artifacts: Artifact[]) => Promise<ActResult>
  openArtifact: (artifact: Artifact) => void
  /** Only what the shell chooses to share with the model. */
  context: () => WorkspaceContext
  spoken: SpokenQuestion | null
  /** True while a reply is on its way or the manual microphone is in use, so hands-free listening waits. */
  onHold: (hold: boolean) => void
}
