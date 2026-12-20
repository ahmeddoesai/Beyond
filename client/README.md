# Beyond client

This is the browser frontend for the Beyond npm workspace. Start at the repository root using Node 22.12+ or a newer supported release.

```sh
npm ci
npm run dev -w client
```

Open the local URL Vite prints. Launch as a guest, open a dock app and drag its title. Focus the title and use arrow keys to move, Shift with arrows to resize, or Enter to maximize and restore. Reload the workspace to recover the layout. Open Settings for scene, language, contrast, motion and frame rate.

## Verification

```sh
npm run check
npm run lint -w client
npm run build -w client
npm run test:browser -w client
```

Playwright uses installed Google Chrome and a simulated capture device. A successful test with that device does not establish physical gesture accuracy. Verify pinch precision, release on loss and contrast with a live camera on the demo hardware.

## Privacy and integration

- Notes and preferences stay in this browser. The layout uses IndexedDB with a local storage fallback. The client validates it with the shared WorkspaceRecord schema and keeps maximization metadata separately. Camera and hand controls always start off.
- Camera permission follows a deliberate action. The app requests video only and ends capture on exit or when the tab hides. See [hand control instructions and notices](src/gestures/README.md) for tracking details.
- The assistant only appears when the browser reports a compatible, installed English model. Image support is checked separately. Nothing triggers an automatic AI model download or a hosted provider call. A real answer needs verification on supported hardware. The client does not call the hosted AI API yet.
- `public/_headers` sets the content security and permissions policies. Cloudflare serves it in production, and vite.config.ts reads it so the development and preview servers send the same headers, including for the gesture worker.

## Sources and event disclosure

Codex generated the client code, original scene artwork and logo under the founder’s direction. Frontend work started around 15:13 UAE time on December 20, 2026, before the [scheduled build start](https://forgehacks-december-2026.devpost.com/updates) at 21:00. Preserve that history and identify any later event work separately.

The three wallpapers were generated with OpenAI image generation and encoded as WebP. Ambient sound is synthesized in the browser. React and React DOM use MIT licenses. Lucide React uses ISC with icon notices. Inter via Fontsource uses OFL 1.1. MediaPipe Tasks Vision and the tracking model use Apache 2.0. Vite, its React plugin, Vitest and Oxlint use MIT. TypeScript and Playwright use Apache 2.0. The root lockfile pins dependencies. See public/licenses and public/tracking for redistribution notices.

## Studio

Use Studio to build a flow diagram from a list of steps or a two-slider calculator from an arithmetic expression. Preview before saving. The library stores project definitions in this browser, including their starting values. A fresh session resets sliders to those defaults. Export a project as JSON to move it to another browser. Imported and generated projects pass the shared Artifact schema before rendering. Mini-apps use the shared arithmetic evaluator.

With a compatible installed model, select a reply format and choose Review in Studio to inspect the result. When image input is available, the camera button in chat takes a single preview after you have enabled the camera. The preview can be removed before sending the question. Saving a project excludes the original image and chat history.
