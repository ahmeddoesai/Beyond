# Beyond client

This is the browser frontend for the Beyond npm workspace. Start at the repository root using Node 22.12+ or a newer supported release.

```sh
npm ci
npm run dev -w client
```

Open the local URL Vite prints. Choose **Start camera** to enter the camera-only workspace (`#camera`). This starts both hand overlays with the microphone disabled, including wake words and push-to-talk. **Standard mode with saved settings** (`#workspace`) keeps the regular backgrounds and optional voice controls.

For a silent shortcut, choose **Silent commands → Open Notes → Start training**. Face the camera alone and wait for **Mouth it now**. Silently repeat the phrase three times, resting with your lips closed after each attempt. Once the shortcut is ready, mouth it again to open Notes. Similar movements may be mistaken for one another. The matcher only understands the patterns you train in this session.

You can also open a dock app and drag its title. Focus the title and use arrow keys to move, Shift with arrows to resize, or Enter to maximize and restore. Reload the workspace to recover the layout. Open Settings for scene, language, contrast, motion and frame rate.

## Verification

```sh
npm run check
npm run lint -w client
npm run build -w client
npm run test:browser -w client
```

Playwright uses installed Google Chrome and a simulated capture device. A successful test with that device does not establish physical gesture accuracy. Verify pinch precision near the screen edges, release on loss, lip recognition, and false activations with a live camera on the demo hardware.

## Privacy and integration

- Notes and preferences stay in this browser. The layout uses IndexedDB with a local storage fallback. The client validates it with the shared WorkspaceRecord schema and keeps maximization metadata separately.
- The camera requests video only. Capture stops when you leave or hide the tab. When you return, the workspace can restart video if the camera setting is on. Watch the camera icon to check or stop capture. Denying access leaves mouse, keyboard and touch controls available.
- [Hand tracking](src/gestures/README.md) and [silent shortcuts](src/silent/README.md) run on this device. No tracking frames or mouth samples are uploaded. Stopping the camera clears the shortcuts.
- Beyond AI uses hosted APIs. Asking a camera question sends a still or crop. In standard mode, voice activation or push-to-talk can request the microphone and send captured speech for transcription. The camera-only workspace disables both paths.
- `public/_headers` sets the content security and permissions policies. Cloudflare serves it in production, and vite.config.ts reads it so the development and preview servers send the same headers, including for the gesture worker.

## Sources and event disclosure

Codex generated the client code, original scene artwork and logo under the founder’s direction. Frontend work started around 15:13 UAE time on December 20, 2026, before the [scheduled build start](https://forgehacks-december-2026.devpost.com/updates) at 21:00. Preserve that history and identify any later event work separately.

The three wallpapers were generated with OpenAI image generation and encoded as WebP. Ambient sound is synthesized in the browser. React and React DOM use MIT licenses. Lucide React uses ISC with icon notices. Inter via Fontsource uses OFL 1.1. MediaPipe Tasks Vision and the hand and face tracking models use Apache 2.0. Vite, its React plugin, Vitest and Oxlint use MIT. TypeScript and Playwright use Apache 2.0. The root lockfile pins dependencies. See public/licenses and public/tracking for redistribution notices.

## Studio

Use Studio to build a flow diagram from a list of steps or a two-slider calculator from an arithmetic expression. Preview before saving. The library stores project definitions in this browser, including their starting values. A fresh session resets sliders to those defaults. Export a project as JSON to move it to another browser. Imported and generated projects pass the shared Artifact schema before rendering. Mini-apps use the shared arithmetic evaluator.

The camera button in chat takes a single preview while the camera is active. You can remove it before sending. A suggestion that explicitly asks about the camera view captures and sends one frame when selected.
