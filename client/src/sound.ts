import { useEffect, useRef, useState } from 'react'

// Synthesize a soft wash of slowly changing tones locally, only on explicit play.
export function useAmbience() {
  const audio = useRef<AudioContext | null>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const silence = () => {
      if (document.hidden || !document.hasFocus()) {
        void audio.current?.close()
        audio.current = null
        setPlaying(false)
      }
    }
    document.addEventListener('visibilitychange', silence)
    return () => {
      document.removeEventListener('visibilitychange', silence)
      void audio.current?.close()
      audio.current = null
    }
  }, [])
  async function toggle() {
    if (audio.current) {
      void audio.current.close()
      audio.current = null
      setPlaying(false)
      return
    }
    try {
      const ctx = new AudioContext()
      audio.current = ctx
      const volume = ctx.createGain()
      volume.gain.value = 0
      volume.connect(ctx.destination)
      for (const [i, hz] of [110, 164.81, 220.07, 277.18, 329.63, 493.88].entries()) {
        const tone = ctx.createOscillator()
        tone.frequency.value = hz
        const gain = ctx.createGain()
        gain.gain.value = 0.07 / (i+1)
        const wave = ctx.createOscillator()
        wave.frequency.value = 0.05 + i * 0.009
        const pulse = ctx.createGain()
        pulse.gain.value = gain.gain.value * 0.86
        wave.connect(pulse).connect(gain.gain)
        tone.connect(gain).connect(volume)
        tone.start()
        wave.start()
      }
      volume.gain.linearRampToValueAtTime(0.56, ctx.currentTime + 1)
      await ctx.resume()
      setPlaying(audio.current === ctx)
    } catch {
      void audio.current?.close()
      audio.current = null
      setFailed(true)
    }
  }
  return { playing, failed, toggle }
}

// A soft two-note chime for alerts, synthesized on the spot. Silently skipped where audio isn't allowed yet.
export function chime() {
  try {
    const context = new AudioContext()
    const now = context.currentTime
    ;[880, 1320].forEach((frequency, i) => {
      const tone = context.createOscillator(), gain = context.createGain()
      tone.type = 'sine'
      tone.frequency.value = frequency
      gain.gain.setValueAtTime(0.0001, now + i * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.14 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.14 + 0.9)
      tone.connect(gain).connect(context.destination)
      tone.start(now + i * 0.14)
      tone.stop(now + i * 0.14 + 1)
    })
    window.setTimeout(() => void context.close(), 1500)
  } catch { /* no audio */ }
}
