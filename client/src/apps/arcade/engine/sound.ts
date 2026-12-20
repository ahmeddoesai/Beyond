export type Cue = 'hit' | 'wall' | 'score' | 'concede' | 'win' | 'lose' | 'start'

const NOTES: Record<Cue, { hz: number[]; gap: number; length: number; wave: OscillatorType; gain: number }> = {
  hit: { hz: [520], gap: 0, length: 0.07, wave: 'triangle', gain: 0.22 },
  wall: { hz: [300], gap: 0, length: 0.05, wave: 'sine', gain: 0.16 },
  score: { hz: [523, 659, 784], gap: 0.07, length: 0.16, wave: 'sine', gain: 0.18 },
  concede: { hz: [392, 294], gap: 0.09, length: 0.18, wave: 'sine', gain: 0.15 },
  win: { hz: [523, 659, 784, 1047], gap: 0.09, length: 0.3, wave: 'triangle', gain: 0.18 },
  lose: { hz: [440, 370, 294], gap: 0.12, length: 0.3, wave: 'sine', gain: 0.15 },
  start: { hz: [440, 660], gap: 0.06, length: 0.12, wave: 'sine', gain: 0.14 },
}

/** Tiny synthesized sound effects, silent until unmuted. `pitch` scales the cue, e.g. with ball speed. */
export function createSfx() {
  let ctx: AudioContext | null = null
  let muted = true
  return {
    setMuted(value: boolean) {
      muted = value
      if (!muted && !ctx) { try { ctx = new AudioContext() } catch { ctx = null } }
      if (!muted && ctx?.state === 'suspended') void ctx.resume()
    },
    play(cue: Cue, pitch = 1) {
      if (muted || !ctx || ctx.state !== 'running') return
      const note = NOTES[cue], now = ctx.currentTime
      note.hz.forEach((hz, i) => {
        if (!ctx) return
        const osc = ctx.createOscillator(), gain = ctx.createGain(), at = now + i * note.gap
        osc.type = note.wave
        osc.frequency.value = hz * pitch
        gain.gain.setValueAtTime(0.0001, at)
        gain.gain.exponentialRampToValueAtTime(note.gain, at + 0.008)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + note.length)
        osc.connect(gain).connect(ctx.destination)
        osc.start(at)
        osc.stop(at + note.length + 0.02)
      })
    },
    close() { void ctx?.close(); ctx = null },
  }
}
export type Sfx = ReturnType<typeof createSfx>
