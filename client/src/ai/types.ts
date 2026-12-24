import type { Action, Artifact, ChatRequest } from '@beyond/shared'

export type Lang = 'en' | 'ar'

/** What the shell reports after performing one AI action. `message` is shown to the user as is. */
export interface ActResult { ok: boolean; message: string }

export type WorkspaceContext = NonNullable<ChatRequest['context']>

export interface BeyondAIProps {
  active: boolean
  lang: Lang
  /** The live passthrough camera, or null when it is off. */
  video: HTMLVideoElement | null
  /** Perform one validated action inside Beyond (the shell flies the AI cursor first). Never throws on purpose. */
  act: (action: Action, artifacts: Artifact[]) => Promise<ActResult>
  openArtifact: (artifact: Artifact) => void
  /** Only what the shell chooses to share with the model. */
  context: () => WorkspaceContext
}
