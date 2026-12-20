import { useCallback, useEffect, useRef, useState } from 'react'

export type CameraState = 'off' | 'starting' | 'live' | 'denied' | 'unavailable'

/**
 * The camera behind Beyond's passthrough and hand tracking. It starts as soon as the workspace
 * opens (launching is the deliberate step; the browser still asks once), stops whenever the tab is
 * hidden or the page is left, and comes back when you return. Video never leaves the device.
 */
export function useCamera(video: HTMLVideoElement | null, wanted: boolean) {
  const [state, setState] = useState<CameraState>('off')
  const stream = useRef<MediaStream | null>(null)
  const attempt = useRef(0)

  const halt = useCallback((next: CameraState) => {
    attempt.current++
    stream.current?.getTracks().forEach(track => track.stop())
    stream.current = null
    if (video) video.srcObject = null
    setState(next)
  }, [video])

  const start = useCallback(async () => {
    if (!video || stream.current || document.hidden || !navigator.mediaDevices?.getUserMedia) {
      if (!navigator.mediaDevices?.getUserMedia) setState('unavailable')
      return
    }
    const id = ++attempt.current
    setState('starting')
    try {
      const source = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false,
      })
      if (id !== attempt.current || document.hidden) {
        source.getTracks().forEach(track => track.stop())
        return
      }
      stream.current = source
      for (const track of source.getTracks()) track.onended = () => { if (attempt.current === id) halt('off') }
      video.srcObject = source
      await video.play()
      if (id === attempt.current) setState('live')
    } catch (error) {
      if (id !== attempt.current) return
      stream.current?.getTracks().forEach(track => track.stop())
      stream.current = null
      video.srcObject = null
      setState(error instanceof DOMException && error.name === 'NotAllowedError' ? 'denied' : 'unavailable')
    }
  }, [video, halt])

  useEffect(() => {
    if (!wanted) { halt('off'); return }
    void start()
    const visibility = () => { if (document.hidden) halt('off'); else void start() }
    const leave = () => halt('off')
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', leave)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', leave)
      halt('off')
    }
  }, [wanted, start, halt])

  return { state, retry: start }
}
