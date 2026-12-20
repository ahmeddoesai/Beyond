# Beyond client

This is the browser frontend for the Beyond npm workspace. Start at the repository root using Node 22.12+ or a newer supported release.

```sh
npm ci
npm run dev -w client
```

Open the local URL Vite prints. **Start camera** opens the guest workspace and requests video. Allow access for a mirrored background and automatic hand tracking. Deny or cancel to keep using the neutral background. To skip capture entirely, open `/#workspace` directly. A reload restores the layout with capture off.

## Controls

- **Windows** — Open an app from the dock. Drag its title to move or an edge to resize. With the title focused, use arrows to move, Shift + arrows to resize and Enter to maximize or restore. Settings includes accent color, language, contrast, transparency, reduced motion and a frame-rate check.
- **Hands** — Show one or both hands. The peach index fingertip controls the pointer. Pinch and release over an app to open it. Hold the pinch on a title to drag or on a corner to resize. [Tracking details](src/gestures/README.md) cover cancellation and controls.
- **Silent commands** — With the camera on, select a phrase and choose **Start training**. Face the camera alone. Wait for each cue, mouth the phrase and close your lips. After three accepted examples, repeat the movement to open Notes, Timer, Calculator, Studio or Settings. This experimental shortcut [matches mouth movements](src/silent/README.md) to your examples. Similar movements can trigger the wrong app.

## Verification

```sh
npm run check
npm run lint -w client
npm run build -w client
npm run test:browser -w client
```

Playwright uses installed Google Chrome and a simulated camera. The worker tests exercise local loading and shutdown. Separate tests inject hand landmarks, mouth movements and assistant responses. On demo hardware, verify real pinch accuracy, resize, cancellation on tracking loss, contrast, silent command repeatability and false activations.

## Privacy and integration

- Notes and preferences stay in this browser. The layout uses IndexedDB with a local storage fallback. The client validates it with the shared WorkspaceRecord schema and keeps maximization metadata separately.
- Tracking workers process video on this device. Beyond never requests microphone access. Pausing hand tracking leaves the camera on. Lip tracking starts only with training. **Stop camera**, leaving the workspace or hiding the tab ends capture and clears all mouth patterns.
- The assistant requires a compatible, installed English browser model. Image support is checked separately. The assistant never starts a model download or calls a hosted provider. Verify a real answer on supported hardware. No billing, deployment or DNS is configured here.
- Vite sets content security and permissions policies in `vite.config.ts`. Production hosting must serve equivalent headers, including for both tracking workers.

## Sources and event disclosure

Codex generated the client code, original scene artwork and logo under the founder’s direction. Frontend work started around 15:13 UAE time on December 20, 2026, before the [scheduled build start](https://forgehacks-december-2026.devpost.com/updates) at 21:00. Preserve that history and identify any later event work separately.

The original three wallpapers used OpenAI image generation and WebP encoding. Only the Ember landing image remains. The earlier prototype synthesized ambient sound in the browser. React, React DOM, Vite, its React plugin, Vitest and Oxlint use MIT. Lucide React uses ISC with icon notices. Inter via Fontsource uses OFL 1.1. MediaPipe Tasks Vision, both tracking models, TypeScript and Playwright use Apache 2.0. The root lockfile pins dependencies. See [licenses](public/licenses) and [tracking notices](public/tracking) for redistribution terms.

## Studio

Use Studio to build a flow diagram from a list of steps or a two-slider calculator from an arithmetic expression. Preview before saving. The library stores project definitions in this browser, including their starting values. A fresh session resets sliders to those defaults. Export a project as JSON to move it to another browser. Imported and generated projects pass the shared Artifact schema before rendering. Mini-apps use the shared arithmetic evaluator.

With a compatible installed model, select a reply format and choose Review in Studio to inspect the result. When image input is available, the camera button in chat takes a single preview after you have enabled the camera. The preview can be removed before sending the question. Saving a project excludes the original image and chat history.
