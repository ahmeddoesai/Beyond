# Silent command tracking

The [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) runs locally in a dedicated worker. The worker measures the mouth shape in each frame. Separate command matching code compares a sequence of shapes to examples taught by the user. The shapes alone cannot reliably distinguish words that look alike.

## Using a shortcut

Choose **Start camera → Silent commands**, pick an app and start training. Mouth the same phrase on three separate cues. Close your lips between attempts. A matching repetition can then open that app. The five targets are Notes, Timer, Calculator, Studio and Settings. The tracker never transcribes text or triggers arbitrary actions.

The matcher compares movement relative to a resting pose. It resamples each gesture and compares its timing and shape to the three examples with dynamic time warping. Ambiguous or inconsistent matches are ignored. Face loss interrupts an attempt. A pause preserves trained patterns in memory, while stopping the camera or choosing **Forget all** clears them.

## Input and privacy

Start this worker only when the user enables silent controls. After `ready`, transfer one `{ frame: ImageBitmap, time: number }` at a time with increasing timestamps in milliseconds. Wait for a reply before transferring the next bitmap. Terminate the worker on stop or camera shutdown.

The worker opens no camera or microphone, writes no storage, and closes each processed bitmap. It checks for a second face, returns no sample unless exactly one is visible, and disables blendshape and transformation matrix outputs. A fetch allowlist restricts the SDK to same-origin GETs for the local model and WASM, with redirects blocked and credentials omitted. Keep the same-origin content security policy when serving the JS loader and worker. Frames and full face landmarks stay in the worker during processing. No identity matching is performed.

## Output

A sample reply contains the input timestamp and either `null` for lost tracking or `{ lips, features }`. The 20 unmirrored outer lip points follow the [MediaPipe lip contour](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/python/solutions/face_mesh_connections.py), starting at landmark 61 and following the upper lip toward 291. Each point has only normalized source-frame x and y coordinates in [0, 1]. Mirror and crop the overlay to match the video.

Measurements use pixels to compensate for the frame aspect ratio. The worker projects onto axes parallel and perpendicular to the line between outer eye corners 33 and 263. One unit equals that span. The projections cancel translation, uniform scaling and in-plane rotation. Significant head turns, occlusion, lighting changes and very small faces can still affect tracking. Missing or off-frame required points, eye spans under 24 pixels, and out-of-range shapes return a null sample.

| Feature index | Measurement | Accepted range |
| --- | --- | --- |
| 0 | Opening between inner lips 13 and 14 | 0 to 1 |
| 1 | Width between corners 61 and 291 | 0.12 to 1 |
| 2 | Opening divided by width, capped at 1 | 0 to 1 |
| 3 | Image-left gap between 81 and 178 | 0 to 1 |
| 4 | Image-right gap between 311 and 402 | 0 to 1 |
| 5 | Upper lip 0 above the midpoint of both corners | −1 to 1 |
| 6 | Lower lip 17 below the midpoint of both corners | −1 to 1 |
| 7 | Rise of the corners above the midpoint of 13 and 14 | −1 to 1 |

These ranges bound the representation. Calibrate motion against each user's resting shape. An individual frame carries no velocity or action.

## Model and license

The unmodified [Google FP16 bundle, version 1](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) is self-hosted at `public/tracking/face_landmarker.task`. The [model card linked by Google](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker) lists Apache-2.0, 3,758,596 bytes and SHA-256 `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`. Verify with `shasum -a 256 public/tracking/face_landmarker.task` from the client folder.

The worker uses the existing Apache-2.0 MediaPipe Tasks Vision package and its Vite-bundled WASM assets. See the [license](../../public/tracking/LICENSE.txt) and [notices](../../public/tracking/NOTICE.txt).

## Verification

Inspect network traffic during startup and tracking. A blank frame should return a null sample. Verify command repeatability, false activations, tracking loss and camera shutdown on the intended device before demonstrating the feature.
