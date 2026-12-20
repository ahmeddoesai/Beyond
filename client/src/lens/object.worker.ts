import { ObjectDetector } from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

/** One detection in frame pixels of the bitmap that was sent. */
export type Found = { label: string; score: number; x: number; y: number; w: number; h: number }

export type Delegate = 'GPU' | 'CPU'

export type Result =
  | { type: 'ready' }
  | { type: 'error' }
  /** The GPU path failed or is too slow. Start a fresh worker on the CPU. */
  | { type: 'fallback' }
  | { type: 'detections'; time: number; width: number; height: number; found: Found[] }

const local = (path: string) => new URL(path, self.location.origin).href
const model = local(import.meta.env.BASE_URL + 'tracking/efficientdet_lite0.tflite')
const assets = new Set([model, local(wasm)])

// MediaPipe includes a metrics client. Limit fetch in this dedicated worker
// to the two static files it needs, without modifying the page's networking.
const loadAsset = self.fetch.bind(self)
self.fetch = async (input, init) => {
  const request = new Request(input, init)
  if (request.method !== 'GET' || !assets.has(request.url)
    || new URL(request.url).origin !== self.location.origin) {
    throw new Error('Only local detection assets may be fetched.')
  }
  return loadAsset(request, { redirect: 'error', credentials: 'omit', mode: 'same-origin' })
}

const report = (response: Result) => self.postMessage(response)

const create = (delegate: Delegate) => ObjectDetector.createFromOptions({
  wasmLoaderPath: local(loader),
  wasmBinaryPath: local(wasm),
  crossOriginStorage: false,
}, {
  baseOptions: { modelAssetPath: model, crossOriginStorage: false, delegate },
  runningMode: 'VIDEO',
  scoreThreshold: 0.45,
  maxResults: 8,
  categoryDenylist: ['???'],
})

async function start(delegate: Delegate) {
  const detector = await create(delegate)
  let slow = 0
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
    const { frame, time } = data
    try {
      const started = performance.now()
      const result = detector.detectForVideo(frame, time)
      // A software-emulated GPU can be several times slower than the CPU path.
      if (delegate === 'GPU' && (slow = performance.now() - started > 150 ? slow + 1 : 0) > 3) {
        return report({ type: 'fallback' })
      }
      const found: Found[] = []
      for (const { categories, boundingBox: box } of result.detections) {
        const best = categories[0]
        if (best && box) found.push({
          label: best.categoryName, score: best.score, x: box.originX, y: box.originY, w: box.width, h: box.height,
        })
      }
      report({ type: 'detections', time, width: frame.width, height: frame.height, found })
    } catch {
      report({ type: delegate === 'GPU' ? 'fallback' : 'error' })
    } finally {
      frame.close()
    }
  }
  report({ type: 'ready' })
}

// The first message picks the delegate. MediaPipe's loader runs once per
// worker, so switching delegates needs a fresh worker.
self.onmessage = ({ data }: MessageEvent<{ delegate: Delegate }>) => {
  start(data.delegate).catch(() => report({ type: data.delegate === 'GPU' ? 'fallback' : 'error' }))
}
