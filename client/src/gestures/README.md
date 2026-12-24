# Local hand controls

The workspace mounts `HandsLayer` when the camera is live and handles permission and shutdown. Each cursor follows the midpoint between thumb and index finger. **Start camera** turns on both overlays and limits the initial Reach setting to 84% so you can aim at an edge without moving your whole hand out of frame. Adjust Reach in Settings → Hands. The overlay stays on the video and shows all 21 landmarks per hand, including the wrist, knuckles and fingertips. The left hand is blue and the right hand is peach. Pinching turns the lines mint.

Open a hand, aim the cursor, then pinch and release to select. Pinch the bar under a window to move it. Pinch one window with both hands and pull apart to enlarge it. Losing tracking or focus cancels a pinch. Open the hand again to rearm. Mouse, touch and keyboard remain available.

The engine targets standard controls automatically. Mark sensitive controls with `data-no-hand` and keep explicit confirmation for sensitive actions. Drag handles must accept synthetic pointer events and handle `pointercancel`.

## Runtime and attribution

- The [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) runs in a dedicated worker. [MediaPipe Tasks Vision 1.5.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) is locked by the client package. Its JavaScript, ES module loader and WebAssembly binary are Apache-2.0. Vite resolves the two `?url` imports from the installed package into local build assets. No separate CDN or copy step is needed.
- The [Google-hosted task file](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) in `public/tracking/` is the unmodified FP16 bundle. The [official linked model card](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) lists Apache-2.0 and SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`. Check an updated download with `shasum -a 256 public/tracking/hand_landmarker.task` before use.
- [License](../../public/tracking/LICENSE.txt) and [notices](../../public/tracking/NOTICE.txt) are unmodified copies of the installed package's LICENSE and NOTICE. Refresh both if upgrading the package.

## Verification

The SDK notice covers usage metrics. This worker limits its fetch calls to the local model and WASM, denies redirects and omits credentials. Maintain the same-origin content security policy when serving the worker. Frames are transferred to the local worker one at a time. The worker closes each bitmap and returns 21 normalized x and y positions per hand and a handedness estimate.

Run `npm test -- src/gestures` from the client folder. After a build, `npm run test:browser -- fullhand.pw.ts` exercises both overlays and pinch cancellation with synthetic landmarks. Before release, inspect browser traffic during startup, tracking, pause and shutdown. Check real pinch precision, failed permissions, lost tracking, absence of off-site requests and private-mode camera shutdown on each demo device.
