// Frames further apart than this break a movement (same gap the old hand tracker used).
const MAX_GAP_MS = 250

type FrameResult = {type:'sample'; time:number}

// Keep only one frame in flight per detector. Close stale frames locally
// before transferring ownership of current ones to the worker.
export function runDetector<T extends FrameResult>(
  video:HTMLVideoElement, worker:Worker, interval:number,
  receive:(frame:T) => void, reset:() => void, error:() => void,
) {
  let disposed = false, busy = false, valid = false
  let animation = 0, sent = 0, lastVideoTime = -1, ignoreThrough = -1
  const startup = window.setTimeout(fail,30_000)
  const listeners = new AbortController()
  function interrupt() {
    ignoreThrough = performance.now()
    valid = false
    reset()
  }
  function stop() {
    if (disposed) return
    disposed = true
    clearTimeout(startup)
    cancelAnimationFrame(animation)
    listeners.abort()
    worker.terminate()
    reset()
  }
  function fail() {
    if (disposed) return
    stop()
    error()
  }
  const visible = () => document.hasFocus() && !document.hidden && !video.paused
  async function loop(now:number) {
    if (disposed) return
    animation = requestAnimationFrame(loop)
    if (valid && now-sent > MAX_GAP_MS) interrupt()
    if (busy && now-sent > 5000) { fail(); return }
    if (busy || !visible() || video.readyState < 2 || now-sent < interval || lastVideoTime === video.currentTime) return
    lastVideoTime = video.currentTime
    sent = now
    busy = true
    try {
      const frame = await createImageBitmap(video)
      if (disposed || now <= ignoreThrough || !visible()) {
        frame.close()
        busy = false
        return
      }
      try { worker.postMessage({ frame, time:now },[frame]) }
      catch { frame.close(); fail() }
    } catch { fail() }
  }
  worker.onerror = fail
  worker.onmessageerror = fail
  worker.onmessage = ({data}: MessageEvent<T | {type:'ready'} | {type:'error'}>) => {
    if (disposed) return
    if (data.type === 'error') return fail()
    if (data.type === 'ready') {
      clearTimeout(startup)
      reset()
      animation = requestAnimationFrame(loop)
      return
    }
    busy = false
    if (!visible() || data.time <= ignoreThrough || performance.now()-data.time > MAX_GAP_MS) return interrupt()
    valid = true
    receive(data)
  }
  const options = { signal:listeners.signal }
  window.addEventListener('blur',interrupt,options)
  window.addEventListener('resize',interrupt,options)
  document.addEventListener('visibilitychange',interrupt,options)
  video.addEventListener('pause',interrupt,options)
  video.addEventListener('emptied',interrupt,options)
  return stop
}
