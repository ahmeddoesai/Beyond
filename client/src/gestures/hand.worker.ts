import { HandLandmarker } from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import type { Hand } from './hands'

export type Result =
  | { type: 'ready' }
  | { type: 'error' }
  | { type: 'sample'; time: number; hands: Hand[] }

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

async function start() {
  const detector = await HandLandmarker.createFromOptions({
    wasmLoaderPath: local(loader),
    wasmBinaryPath: local(wasm),
    crossOriginStorage: false,
  }, {
    baseOptions: { modelAssetPath: model, crossOriginStorage: false },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.65,
    minHandPresenceConfidence: 0.65,
    minTrackingConfidence: 0.6,
  })
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
    const { frame, time } = data
    try {
      const { landmarks, handedness } = detector.detectForVideo(frame, time)
      const hands = landmarks.map((points, index) => ({
        points: points.map(({x,y,z}) => ({x,y,z})),
        side:handedness[index]?.[0]?.categoryName ?? '',
      }))
      report({ type:'sample', time, hands })
    } catch {
      report({ type: 'error' })
    } finally {
      frame.close()
    }
  }
  report({ type: 'ready' })
}

start().catch(() => report({ type: 'error' }))
