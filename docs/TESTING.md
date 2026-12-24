# Release acceptance checklist
- Guest launch works with camera/mic denied; no login required; keyboard-only navigation; window bounds, drag/resize/minimize/maximize/close, reload restore.
- Camera toggles stop tracks; Private mode transmits zero frames (inspect network); snapshot consent; visible mic state and stop on disable.
- Gesture calibration and pinch/drag repeatability; tracking loss releases safely; no accidental repeated clicks; alternatives usable.
- Actual AI responses and artifacts with exact provider/local mode; timeout/quota/cancel/unavailable paths honest. No mock response in user flow.
- Malformed artifact/action rejected, no arbitrary code or unapproved actions; save/reopen works; sensitive operations confirm.
- Quota concurrency/idempotency, admin auth, cross-user access denial, emergency kill switch (if hosted enabled).
- Mobile/desktop rendering, Chrome/Edge on demo devices; Safari/Firefox/mobile/WebXR capabilities tested when available; document limitations. Contrast, focus, reduced motion, RTL and zoom.
- Benchmark frame times, tracking stability, startup and memory on real devices when possible. Verify degraded mode; no false FPS claims. Founder webcam/device check needed if cloud tools cannot access camera.
- Arcade: collision/scoring, pause, seated mode, keyboard alternatives, original media; no AI calls.
- Lint, typecheck, build, unit/integration and browser tests. Record actual output and known defects. No untested claims. Freeze on Dec 25 unless fixing critical bugs.

## Voice activation
Run `npm run build -w client`, then `npm run test:browser -w client -- voice.pw.ts`. Recorded clips go through `getUserMedia`, the audio thread, the voice worker and the real models in Chrome. The hosted AI is mocked. The clips are synthetic voices ([origin and licence](../client/e2e/fixtures/voice/README.md)), so these tests show that the pipeline works, not how well it hears people.

### Needs a person with a microphone
Recognition of real voices, accents and distances; a laptop's own speakers and noise suppression; Bluetooth and unplugged microphones; the browser's permission prompt; battery use over a long session; Arabic; Safari and Firefox.
