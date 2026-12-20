import { FaceLandmarker } from '@mediapipe/tasks-vision'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

type Point = { x: number; y: number }
export type FaceSample = { features: number[]; lips: Point[] }
export type FaceResult =
  | { type: 'ready' }
  | { type: 'error' }
  | { type: 'sample'; time: number; sample: FaceSample | null }

const local = (path: string) => new URL(path, self.location.origin).href
const model = local(import.meta.env.BASE_URL + 'tracking/face_landmarker.task')
const assets = new Set([model, local(wasm)])

// Isolate the SDK's network access to the model and WASM on this origin.
const loadAsset = self.fetch.bind(self)
self.fetch = async (input, init) => {
  const request = new Request(input, init)
  if (request.method !== 'GET' || !assets.has(request.url)
    || new URL(request.url).origin !== self.location.origin) {
    throw new Error('Only local tracking assets may be fetched.')
  }
  return loadAsset(request, { redirect: 'error', credentials: 'omit', mode: 'same-origin' })
}

const outline = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146]
const required = [...outline, 33, 263, 13, 14, 81, 178, 311, 402]

function mouth(points: Point[] | undefined, w: number, h: number): FaceSample | null {
  if (!points || !required.every(i => {
    const p = points[i]
    return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
  })) return null

  // Project in pixel space to correct for video aspect ratio. The line between
  // the outer eye corners sets both orientation and scale. No eye data leaves here.
  const dx = (points[263].x - points[33].x) * w
  const dy = (points[263].y - points[33].y) * h
  const span2 = dx * dx + dy * dy
  if (span2 < 24 * 24) return null
  const down = (i: number) => (
    ((points[i].y - points[61].y) * h * dx - (points[i].x - points[61].x) * w * dy) / span2
  )
  const width = ((points[291].x - points[61].x) * w * dx + (points[291].y - points[61].y) * h * dy) / span2
  if (width < .12 || width > 1) return null

  const gap = (upper: number, lower: number) => Math.max(0, down(lower) - down(upper))
  const open = gap(13, 14)
  const corners = down(291) / 2
  const features = [
    open, width, Math.min(1, open / width), gap(81, 178), gap(311, 402),
    corners - down(0), down(17) - corners, (down(13) + down(14)) / 2 - corners,
  ]
  if (features.some(n => !Number.isFinite(n) || Math.abs(n) > 1)) return null
  return { features, lips: outline.map(i => ({ x: points[i].x, y: points[i].y })) }
}

const report = (response: FaceResult) => self.postMessage(response)

async function start() {
  const detector = await FaceLandmarker.createFromOptions({
    wasmLoaderPath: local(loader),
    wasmBinaryPath: local(wasm),
    crossOriginStorage: false,
  }, {
    baseOptions: { modelAssetPath: model, crossOriginStorage: false },
    runningMode: 'VIDEO',
    numFaces: 2,
    minFaceDetectionConfidence: 0.65,
    minFacePresenceConfidence: 0.65,
    minTrackingConfidence: 0.6,
    outputFaceBlendshapes: false,
    outputFacialTransformationMatrixes: false,
  })
  self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
    const { frame, time } = data
    try {
      const faces = detector.detectForVideo(frame, time).faceLandmarks
      const face = faces.length === 1 ? faces[0] : undefined
      report({ type: 'sample', time, sample: mouth(face, frame.width, frame.height) })
    } catch {
      report({ type: 'error' })
    } finally {
      frame.close()
    }
  }
  report({ type: 'ready' })
}

start().catch(() => report({ type: 'error' }))
