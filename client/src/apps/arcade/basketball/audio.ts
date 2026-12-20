// Small synthesized arcade sounds: no audio files, nothing leaves the device.

export type SoundName =
  | 'start' | 'grab' | 'throw' | 'rim' | 'board' | 'bounce' | 'swish' | 'score' | 'miss'
  | 'pop' | 'gold' | 'tick' | 'end'
export type Sound = (name: SoundName, pitch?: number) => void

let audio: AudioContext | null = null
let master: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null

function context(): AudioContext | null {
  if (!audio) {
    try {
      audio = new AudioContext()
      master = audio.createGain()
      master.gain.value = 0.55
      master.connect(audio.destination)
    } catch { return null }
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {})
  return audio
}

function envelope(ctx: AudioContext, at: number, dur: number, volume: number) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  gain.connect(master!)
  return gain
}

function tone(ctx: AudioContext, at: number, from: number, to: number, dur: number, volume: number, type: OscillatorType = 'sine') {
  const osc = ctx.createOscillator()
  osc.type = type
  osc.frequency.setValueAtTime(from, at)
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + dur)
  osc.connect(envelope(ctx, at, dur, volume))
  osc.start(at)
  osc.stop(at + dur + 0.02)
}

function noise(ctx: AudioContext, at: number, dur: number, volume: number, frequency: number, type: BiquadFilterType = 'bandpass') {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.6), ctx.sampleRate)
    const data = noiseBuffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  source.connect(filter).connect(envelope(ctx, at, dur, volume))
  source.start(at)
  source.stop(at + dur + 0.02)
}

export function play(name: SoundName, pitch = 1) {
  const ctx = context()
  if (!ctx) return
  const t = ctx.currentTime
  switch (name) {
    case 'start': tone(ctx, t, 440, 440, 0.12, 0.18, 'triangle'); tone(ctx, t + 0.1, 660, 660, 0.22, 0.18, 'triangle'); break
    case 'grab': tone(ctx, t, 280, 420, 0.07, 0.14); break
    case 'throw': noise(ctx, t, 0.22, 0.12 * pitch, 900); break
    case 'rim': tone(ctx, t, 620, 600, 0.28, 0.07 * pitch, 'triangle'); tone(ctx, t, 1430, 1400, 0.18, 0.025 * pitch, 'square'); break
    case 'board': tone(ctx, t, 150, 90, 0.14, 0.22 * pitch); noise(ctx, t, 0.08, 0.08 * pitch, 400, 'lowpass'); break
    case 'bounce': tone(ctx, t, 110, 60, 0.13, 0.2 * pitch); break
    case 'swish': noise(ctx, t, 0.38, 0.16, 3200, 'highpass'); break
    case 'score': [523.25, 659.25, 783.99].forEach((hz, i) => tone(ctx, t + i * 0.06, hz * pitch, hz * pitch, 0.32, 0.11, 'triangle')); break
    case 'miss': tone(ctx, t, 300, 180, 0.3, 0.08, 'triangle'); break
    case 'pop': tone(ctx, t, 520 * pitch, 1150 * pitch, 0.07, 0.17); noise(ctx, t, 0.04, 0.05, 2600); break
    case 'gold': [987.77, 1318.5, 1975.5].forEach((hz, i) => tone(ctx, t + i * 0.045, hz, hz, 0.25, 0.08, 'triangle')); break
    case 'tick': tone(ctx, t, 1000, 1000, 0.035, 0.06, 'square'); break
    case 'end': [392, 523.25, 659.25, 783.99].forEach((hz, i) => tone(ctx, t + i * 0.09, hz, hz, 0.5, 0.1, 'triangle')); break
  }
}
