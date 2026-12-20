# Local hand controls

**Start camera** requests video and starts hand tracking when playback begins. Direct entry to `/#workspace` or a reload keeps capture off. To start from there, choose **Camera off** then **Turn on camera**. Denying permission leaves a neutral workspace with mouse, touch and keyboard controls.

The overlay draws 21 landmarks per hand, up to 42. The peach hand controls one pointer. The blue hand is visual only. Open your hand and point with the index fingertip. Pinch thumb and index together, then release over the same button to select. Hold a pinch on a title to move a window or on an edge or corner to resize it. Release to finish. If the active hand disappears or the tracker cannot tell the hands apart, the gesture is canceled. Open your hand again to resume.

Pausing or stopping hand tracking leaves the camera on. [Silent commands](../silent/README.md) run separately after explicit training starts. **Stop camera**, leaving the workspace or hiding the tab stops both workers and clears mouth patterns.

## Integration

`Camera` owns permission and shutdown. `GesturePointer` projects onto a centered, mirrored full-screen video with `object-fit: cover`. Mark safe buttons with `data-gesture`. Exclude permission, submission, deletion and other sensitive controls. Titles use `data-drag-handle` and edges use `data-resize`. Both must accept synthetic pointer events and discard unfinished changes on `pointercancel`.

## Runtime and attribution

- The [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) runs in a dedicated worker. [MediaPipe Tasks Vision 1.5.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) is locked by the client package. Its JavaScript, ES module loader and WebAssembly binary are Apache-2.0. Vite resolves the two `?url` imports from the installed package into local build assets. No separate CDN or copy step is needed.
- The [Google-hosted task file](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) in `public/tracking/` is the unmodified FP16 bundle. The [official linked model card](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) lists Apache-2.0 and SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`. Check an updated download with `shasum -a 256 public/tracking/hand_landmarker.task` before use.
- [License](../../public/tracking/LICENSE.txt) and [notices](../../public/tracking/NOTICE.txt) are unmodified copies of the installed package's LICENSE and NOTICE. Refresh both if upgrading the package.

## Verification

The SDK notice covers usage metrics. The worker restricts fetch to the local model and WASM, denies redirects and omits credentials. Maintain the same-origin content security policy when serving it. The worker closes each bitmap and returns hand landmarks and handedness. The client measures pinch distance relative to palm size.

From `client/`, run `npm test -- src/gestures`. After building, run `npm run test:browser -- camera.pw.ts fullhand.pw.ts`. Chrome uses simulated video. The full-hand tests inject landmarks. On demo hardware, verify precision, denied permission, hand switching, cancellation, shutdown and absence of off-site requests during startup, tracking and pause.
