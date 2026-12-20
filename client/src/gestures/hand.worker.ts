import { HandLandmarker } from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

/** One detected hand: 21 landmarks as [x, y] in 0..1 of the frame, and MediaPipe's handedness label. */
export interface DetectedHand { points: [number, number][]; label: 'Left' | 'Right'; score: number }

export type Result =
  | { type: 'ready'; gpu: boolean }
  | { type: 'error' }
  | { type: 'hands'; time: number; width: number; height: number; hands: DetectedHand[] }

export type Request = { frame: ImageBitmap; time: number } | { hands: 1 | 2 }

const local = (path: string) => new URL(path, self.location.origin).href
const model = local(import.meta.env.BASE_URL + 'tracking/hand_landmarker.task')
const assets = new Set([model, local(wasm)])

// MediaPipe includes a metrics client. Limit fetch in this dedicated worker
// to the two static files it needs, without modifying the page's networking.
const loadAsset = self.fetch.bind(self)
self.fetch = async (input, init) => {
  const request = new Request(input, init)
  if (request.method !== 'GET' || !assets.has(request.url)
    || new URL(request.url).origin !== self.location.origin) {
    throw new Error('Only local tracking assets may be fetched.')
  }
  return loadAsset(request, { redirect: 'error', credentials: 'omit', mode: 'same-origin' })
}

const report = (response: Result) => self.postMessage(response)

function create(delegate: 'GPU' | 'CPU') {
  return HandLandmarker.createFromOptions({
    wasmLoaderPath: local(loader),
    wasmBinaryPath: local(wasm),
    crossOriginStorage: false,
  }, {
    baseOptions: { modelAssetPath: model, crossOriginStorage: false, delegate },
    ...(delegate === 'GPU' ? { canvas: new OffscreenCanvas(1, 1) } : {}),
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.6,
    minHandPresenceConfidence: 0.6,
    minTrackingConfidence: 0.55,
  })
}

async function start() {
  // The GPU path is several times faster where WebGL works in a worker; fall back to the CPU.
  let gpu = true
  let detector: HandLandmarker
  try { detector = await create('GPU') } catch { gpu = false; detector = await create('CPU') }
  let last = 0
  self.onmessage = ({ data }: MessageEvent<Request>) => {
    if ('hands' in data) { void detector.setOptions({ numHands: data.hands }); return }
    const { frame, time } = data
    try {
      // Timestamps must increase strictly for video mode.
      last = Math.max(last + 1, Math.round(time))
      const result = detector.detectForVideo(frame, last)
      const hands = result.landmarks.map((marks, i): DetectedHand => {
        const category = result.handedness[i]?.[0]
        return {
          points: marks.map(m => [m.x, m.y] as [number, number]),
          label: category?.categoryName === 'Left' ? 'Left' : 'Right',
          score: category?.score ?? 0,
        }
      })
      report({ type: 'hands', time, width: frame.width, height: frame.height, hands })
    } catch {
      report({ type: 'error' })
    } finally {
      frame.close()
    }
  }
  report({ type: 'ready', gpu })
}

start().catch(() => report({ type: 'error' }))
