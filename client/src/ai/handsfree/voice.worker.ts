import load from 'sherpa-onnx/sherpa-onnx-wasm-nodejs.js'
import wasm from 'sherpa-onnx/sherpa-onnx-wasm-nodejs.wasm?url'
import kws, { type Stream } from 'sherpa-onnx/sherpa-onnx-kws.js'
import vad from 'sherpa-onnx/sherpa-onnx-vad.js'
import asr from 'sherpa-onnx/sherpa-onnx-asr.js'
import type { TranscribeRequest } from '@beyond/shared'
import type { Lang } from '../types'
import { Listener, RATE, type Ears } from './listener'
import { spellings } from './word'

/** Every command carries a new `turn`; what was heard before the page's latest command is stale. */
export type Command = { turn: number } & ({ type: 'open'; mic: MessagePort; lang: Lang; word: string } | { type: 'listen'; on: boolean } | { type: 'cancel' | 'close' })
export type Report =
  | { type: 'ready' }
  | { type: 'failed'; reason: string }
  | { type: 'wake' | 'dropped'; turn: number }
  | { type: 'heard'; turn: number; text: string }
  | { type: 'question'; turn: number; text: string; paused: boolean; audio: TranscribeRequest['audio'] }

const report = (message: Report) => self.postMessage(message)
// Cloudflare serves files of up to 25 MiB, so the largest model comes in two parts.
const FILES = ['vad.onnx', 'wake-encoder.onnx', 'wake-decoder.onnx', 'wake-joiner.onnx', 'wake-tokens.txt', 'words-encoder.ort', 'words-tokens.txt']
const PARTS = ['words-decoder.ort.1', 'words-decoder.ort.2']

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const response = await fetch(path, { redirect: 'error', credentials: 'omit', mode: 'same-origin' })
  if (!response.ok) throw new Error('Voice file missing.')
  return response.arrayBuffer()
}
const fetchAll = (names: string[]) => Promise.all(names.map(name => fetchBytes(`${import.meta.env.BASE_URL}voice/${name}`)))

async function loadEars(word: string): Promise<Ears & { reset(): void }> {
  const [wasmBinary, files, parts] = await Promise.all([fetchBytes(wasm), fetchAll(FILES), fetchAll(PARTS)])
  // Its own messages stay out of the console: they can quote what was said.
  const runtime = await load({ wasmBinary, print: () => {}, printErr: () => {} })
  for (const [i, name] of FILES.entries()) runtime.FS.writeFile(name, new Uint8Array(files[i]!))
  runtime.FS.writeFile('words-decoder.ort', new Uint8Array(await new Blob(parts).arrayBuffer()))

  const cpu = { provider: 'cpu', numThreads: 1, debug: 0 }
  const voice = vad.createVad(runtime, {
    sileroVad: { model: 'vad.onnx', threshold: 0.5, minSilenceDuration: 0.1, minSpeechDuration: 0.1, maxSpeechDuration: 30, windowSize: 512 },
    sampleRate: RATE, bufferSizeInSeconds: 5, ...cpu,
  })
  const spotter = kws.createKws(runtime, {
    featConfig: { samplingRate: RATE, featureDim: 80 },
    modelConfig: { transducer: { encoder: 'wake-encoder.onnx', decoder: 'wake-decoder.onnx', joiner: 'wake-joiner.onnx' }, tokens: 'wake-tokens.txt', modelType: '', ...cpu },
    maxActivePaths: 32, numTrailingBlanks: 0, keywordsScore: 1, keywordsThreshold: 0.03,
    // Lenient, because the listener checks what follows. A higher score makes some names ("Luna") fire on anything.
    keywords: spellings(word, new TextDecoder().decode(files[FILES.indexOf('wake-tokens.txt')])).join('\n'),
  })
  const recognizer = new asr.OfflineRecognizer({
    featConfig: { sampleRate: RATE, featureDim: 80 },
    modelConfig: { moonshine: { encoder: 'words-encoder.ort', mergedDecoder: 'words-decoder.ort' }, tokens: 'words-tokens.txt', ...cpu },
    decodingMethod: 'greedy_search',
  }, runtime)
  for (const name of [...FILES, 'words-decoder.ort']) runtime.FS.unlink(name)

  let stream: Stream | undefined
  return {
    speech(frame) {
      voice.acceptWaveform(frame)
      while (!voice.isEmpty()) voice.pop()
      return voice.isDetected()
    },
    wake(audio, begin) {
      if (begin) { stream?.free(); stream = spotter.createStream() }
      if (!stream) return null
      stream.acceptWaveform(RATE, audio)
      while (spotter.isReady(stream)) {
        spotter.decode(stream)
        const { keyword, timestamps } = spotter.getResult(stream)
        if (keyword) return { start: timestamps[0]!, end: timestamps.at(-1)! }
      }
      return null
    },
    words(audio) {
      const clip = recognizer.createStream()
      clip.acceptWaveform(RATE, audio)
      recognizer.decode(clip)
      const { text } = recognizer.getResult(clip)
      clip.free()
      return text
    },
    reset: () => voice.reset(),
  }
}

function wav(samples: Float32Array): TranscribeRequest['audio'] {
  const bytes = new Uint8Array(44 + samples.length * 2), view = new DataView(bytes.buffer)
  const text = (at: number, value: string) => bytes.set(new TextEncoder().encode(value), at)
  text(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true)
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true)
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, samples.length * 2, true)
  for (const [i, v] of samples.entries()) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32_767, true)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mimeType: 'audio/wav', dataBase64: btoa(binary) }
}

let ears: ReturnType<typeof loadEars> | undefined
let mic: MessagePort | undefined, listener: Listener | undefined, on = true, turn = 0
// The kind of error only: a message could quote what was said.
const fail = (error: unknown) => { mic?.close(); report({ type: 'failed', reason: error instanceof Error ? error.name : 'Error' }) }

self.onmessage = async ({ data }: MessageEvent<Command>) => {
  turn = data.turn
  if (data.type === 'listen') on = data.on
  if (data.type === 'open') {
    mic?.close()
    const port = mic = data.mic
    // Sound from before the models are ready is dropped: kept, it could be used after listening was paused.
    port.onmessage = () => {}
    const heard = await (ears ??= loadEars(data.word)).catch(fail)
    if (!heard || mic !== port) return
    heard.reset()
    const current = listener = new Listener(heard, data.lang, event =>
      report(event.type === 'question' ? { ...event, turn, audio: wav(event.audio) } : { ...event, turn }), data.word)
    let first = true
    port.onmessage = ({ data: frame }: MessageEvent<Float32Array>) => {
      try {
        if (on) current.push(frame)
        if (first) report({ type: 'ready' })
        first = false
      } catch (error) { fail(error) }
    }
    return
  }
  if (data.type === 'close') { mic?.close(); mic = undefined }
  if (data.type === 'cancel') listener?.cancel()
  else listener?.reset()
}
