import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { startHands, type EngineSettings } from './engine'
import { handsStore, type Side } from './store'
import './hands.css'

/** Runs hand tracking on the passthrough video and draws a glass cursor per hand. */
export function HandsLayer({ video, settings, skeleton }: { video: HTMLVideoElement; settings: EngineSettings; skeleton: boolean }) {
  const right = useRef<HTMLDivElement>(null)
  const left = useRef<HTMLDivElement>(null)
  const bones = useRef<HTMLCanvasElement>(null)
  const latest = useRef(settings)
  const showBones = useRef(skeleton)
  useLayoutEffect(() => {
    latest.current = settings
    showBones.current = skeleton
  })
  useEffect(() => startHands(video, () => latest.current, {
    cursor: (side: Side) => (side === 'right' ? right : left).current,
    skeleton: () => showBones.current ? bones.current : null,
  }), [video])
  return <>
    {skeleton && <canvas ref={bones} className="hand-bones" aria-hidden="true"/>}
    <div ref={right} className="hand-cursor" data-side="right" hidden aria-hidden="true"><i className="hand-ripple"/></div>
    <div ref={left} className="hand-cursor" data-side="left" hidden aria-hidden="true"><i className="hand-ripple"/></div>
  </>
}

/** A compact summary that only changes when the status or the hands in view change. */
export function useHandsSummary() {
  const key = useSyncExternalStore(handsStore.subscribe, () => {
    const { status, hands } = handsStore.get()
    return `${status}|${hands.map(h => h.side).sort().join(',')}`
  })
  const [status, sides] = key.split('|')
  return { status: status as ReturnType<typeof handsStore.get>['status'], sides: sides ? sides.split(',') as Side[] : [] }
}
