# Local hand controls

Mount `GesturePointer` only after the user enables gestures and the camera is playing. The parent owns permission and camera shutdown. Pausing gestures stops the worker and leaves the camera alone. The component assumes a centered full-screen video with `object-fit: cover` and horizontal mirroring.

Open one hand, point with the index finger, pinch thumb and index together, then separate them to select. Drag a window by pinching over its title, moving, then releasing. If tracking drops, open the hand to rearm. Mouse, touch and keyboard remain available.

Only add `data-gesture` to safe buttons. Never mark permission, submission, deletion or other sensitive controls. The title must expose `data-drag-handle`, accept synthetic pointer events and cancel an unfinished move on `pointercancel`.

## Runtime and attribution

- The [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) runs in a dedicated worker. [MediaPipe Tasks Vision 1.5.0](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/1.5.0) is locked by the client package. Its JavaScript, ES module loader and WebAssembly binary are Apache-2.0. Vite resolves the two `?url` imports from the installed package into local build assets. No separate CDN or copy step is needed.
- The [Google-hosted task file](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) in `public/tracking/` is the unmodified FP16 bundle. The [official linked model card](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) lists Apache-2.0 and SHA-256 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`. Check an updated download with `shasum -a 256 public/tracking/hand_landmarker.task` before use.
- [License](../../public/tracking/LICENSE.txt) and [notices](../../public/tracking/NOTICE.txt) are unmodified copies of the installed package's LICENSE and NOTICE. Refresh both if upgrading the package.

## Verification

The SDK notice covers usage metrics. This worker limits its fetch calls to the local model and WASM, denies redirects and omits credentials. Maintain the same-origin content security policy when serving the worker. Frames are transferred to the local worker one at a time. The worker closes each bitmap and returns a fingertip position and pinch ratio.

Run `npm test -- src/gestures/pinch.test.ts` from the client folder. Before release, inspect browser traffic during startup, tracking, pause and shutdown. Check real pinch precision, failed permissions, lost tracking, absence of off-site requests and private-mode camera shutdown on each demo device.
