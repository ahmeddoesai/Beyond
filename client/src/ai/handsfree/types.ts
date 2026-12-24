import type { TranscribeRequest } from '@beyond/shared'
import type { Lang } from '../types'

export type EngineProblem = 'denied' | 'no_mic' | 'unsupported' | 'lost' | 'failed'

/** What the on-device listener reports. Nothing here has left the device. */
export type EngineEvent =
  /** The microphone is open and the wake word is being listened for. */
  | { type: 'ready' }
  /** Audio flows again but the models are still loading; `ready` follows. */
  | { type: 'starting' }
  /** The browser holds audio back until the page gets a real click or key press. */
  | { type: 'blocked' }
  | { type: 'wake' }
  /** Rough on-device words of the question so far, without the wake word. */
  | { type: 'heard'; text: string }
  /** The person finished. `audio` is a 16 kHz mono WAV that starts up to a second before the wake word; `text` is the on-device guess;
      `paused` means there was a silence after the wake word, so what follows is certainly meant for Beyond. */
  | { type: 'question'; text: string; paused: boolean; audio: TranscribeRequest['audio'] }
  /** Woke up, but no question followed. Already waiting for the next wake word. */
  | { type: 'dropped' }
  /** `lost` recovers by itself and is followed by `ready`; the others need `open()` again. */
  | { type: 'problem'; code: EngineProblem }

export interface Engine {
  /** Ask for the microphone and start listening. Safe to call when already open. */
  open(): void
  /** Release the microphone and forget buffered audio; models stay loaded for the next `open()`. */
  close(): void
  /** While false, wake words are ignored and nothing is buffered (AI is thinking, or the manual mic is in use). */
  listen(on: boolean): void
  /** Abandon the current question and wait for the next wake word. */
  cancel(): void
  /** Close and free everything. */
  dispose(): void
  /** Live microphone signal for the waveform, or null while closed. */
  readonly analyser: AnalyserNode | null
}

export type CreateEngine = (onEvent: (event: EngineEvent) => void, lang: Lang, word: string) => Engine
