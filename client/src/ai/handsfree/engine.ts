import worklet from './mic.worklet.ts?worker&url'
import type { CreateEngine, Engine, EngineProblem } from './types'
import type { Command, Report } from './voice.worker'

const RETRY_MS = 1_500
type Message = Command extends infer C ? C extends Command ? Omit<C, 'turn'> : never : never

function problemOf(error: unknown): EngineProblem {
  const name = error instanceof DOMException ? error.name : ''
  return name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : name === 'NotFoundError' ? 'no_mic'
    // Another app is using the microphone: worth trying again.
    : name === 'NotReadableError' || name === 'AbortError' ? 'failed' : 'unsupported'
}

/** Microphone → audio thread → voice worker. The page only ever sees events, never background audio. */
export const createEngine: CreateEngine = (onEvent, lang, word): Engine => {
  let session: AbortController | null = null
  let worker: Worker | undefined
  let analyser: AnalyserNode | null = null
  let turn = 0, listening = true, loaded = false

  const send = (message: Message, transfer: Transferable[] = []) => worker?.postMessage({ ...message, turn: ++turn }, transfer)

  function stop() {
    session?.abort()
    session = null
    analyser = null
    loaded = false
  }
  function fail(code: EngineProblem) {
    stop()
    if (code === 'failed') { worker?.terminate(); worker = undefined }
    onEvent({ type: 'problem', code })
  }

  /** The models are fetched only once a microphone has been allowed. */
  function start() {
    if (worker) return
    const current = worker = new Worker(new URL('./voice.worker.ts', import.meta.url), { type: 'module' })
    current.onerror = () => { if (worker === current) fail('failed') }
    current.onmessage = ({ data }: MessageEvent<Report>) => {
      if (worker !== current) return
      if (data.type === 'failed') { console.error('Voice activation stopped:', data.reason); return fail('failed') }
      if (data.type === 'ready') { if (session) { loaded = true; onEvent(data) } return }
      if (!session || data.turn !== turn) return
      onEvent(data)
    }
    send({ type: 'listen', on: listening })
  }

  async function connect(signal: AbortSignal, again: boolean): Promise<void> {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    } catch (error) {
      if (signal.aborted) return
      const code = problemOf(error)
      return again && code !== 'denied' ? retry(signal) : fail(code)
    }
    const release = () => { for (const track of stream.getTracks()) track.stop() }
    // A browser permission prompt may resolve after the user has left or turned this off.
    if (signal.aborted) return release()
    if (document.hidden) { release(); return stop() }
    signal.addEventListener('abort', release)

    let audio: AudioContext
    try {
      // The browser resamples to what the models expect.
      audio = new AudioContext({ sampleRate: 16_000 })
      signal.addEventListener('abort', () => { audio.onstatechange = null; void audio.close().catch(() => undefined) })
      await audio.audioWorklet.addModule(worklet)
      if (signal.aborted) return
      const source = audio.createMediaStreamSource(stream), tap = new AudioWorkletNode(audio, 'beyond-mic'), { port1, port2 } = new MessageChannel()
      analyser = audio.createAnalyser()
      analyser.fftSize = 512
      // The tap outputs silence; being connected is what keeps every browser running it.
      source.connect(analyser)
      source.connect(tap).connect(audio.destination)
      tap.port.postMessage(null, [port1])
      start()
      send({ type: 'open', mic: port2, lang, word }, [port2])
    } catch {
      if (!signal.aborted) fail('unsupported')
      return
    }

    stream.getAudioTracks()[0]!.addEventListener('ended', () => {
      if (signal.aborted) return
      stop()
      send({ type: 'close' })
      session = new AbortController()
      onEvent({ type: 'problem', code: 'lost' })
      void connect(session.signal, true)
    }, { once: true })

    let blocked = false
    const check = () => {
      if (signal.aborted || (audio.state !== 'running') === blocked) return
      blocked = !blocked
      onEvent({ type: blocked ? 'blocked' : loaded ? 'ready' : 'starting' })
    }
    const resume = () => { if (audio.state !== 'running') void audio.resume().catch(() => undefined) }
    for (const type of ['pointerup', 'click', 'keydown']) window.addEventListener(type, resume, { capture: true, signal })
    resume()
    // It always starts suspended for a moment; only a lasting hold is the browser waiting for a click.
    setTimeout(() => { if (!signal.aborted) { audio.onstatechange = check; check() } }, 600)
  }

  /** The microphone went away: try again when a device appears, or after a moment. */
  function retry(signal: AbortSignal) {
    const waiting = new AbortController()
    const next = () => { waiting.abort(); if (!signal.aborted) void connect(signal, true) }
    const timer = setTimeout(next, RETRY_MS)
    waiting.signal.addEventListener('abort', () => clearTimeout(timer))
    signal.addEventListener('abort', () => waiting.abort(), { signal: waiting.signal })
    navigator.mediaDevices.addEventListener('devicechange', next, { signal: waiting.signal })
  }

  return {
    get analyser() { return analyser },
    open() {
      if (session) return
      const { signal } = session = new AbortController()
      // Waiting a moment means StrictMode's immediate unmount never asks for the microphone.
      queueMicrotask(() => {
        if (signal.aborted) return
        if (!navigator.mediaDevices?.getUserMedia || typeof AudioWorkletNode === 'undefined') return fail('unsupported')
        void connect(signal, false)
      })
    },
    close() { stop(); send({ type: 'close' }) },
    listen(on) { listening = on; send({ type: 'listen', on }) },
    cancel() { send({ type: 'cancel' }) },
    dispose() { stop(); worker?.terminate(); worker = undefined },
  }
}
