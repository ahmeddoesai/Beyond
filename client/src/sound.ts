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
