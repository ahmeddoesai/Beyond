# How Beyond works

[Overview](../README.md) · [API contracts](CONTRACTS.md) · [Data and quotas](SECURITY_BUDGET.md) · [Verification](TESTING.md)

![MediaPipe supplies local input to the React workspace. User requests reach a Cloudflare Worker, which calls Workers AI and returns validated results. Community posts use D1.](media/architecture.webp)

## A pinch becomes a window movement

The [camera hook](../client/src/camera.ts) owns the video stream. A [worker](../client/src/gestures/hand.worker.ts) runs MediaPipe on frames. The [hand tracker](../client/src/gestures/hand.ts) smooths landmarks and uses different pinch and release thresholds to reduce unintended toggles. The [engine](../client/src/gestures/engine.ts) maps the points to screen coordinates and dispatches pointer events.

The [window manager](../client/src/windows/) handles focus, movement, resizing and persistence. This gives hands and conventional pointers a shared set of controls. Keeping both hands in view matters because a partial hand at the edge can interrupt a gesture.

[Voice Activation](../client/src/ai/handsfree/) is optional. An audio worklet passes microphone frames to a [worker](../client/src/ai/handsfree/voice.worker.ts), which detects speech, spots the wake word and reads a rough transcript on the device. The [listener](../client/src/ai/handsfree/listener.ts) decides where a question starts and ends. The finished clip goes to transcription, and its text is asked in Beyond AI like a typed question.

[Lens](../client/src/lens/) runs a separate local object detector. Selecting a detected object sends a crop for a vision question. **Send scene to AI** sends a still of the wider view.

## A prompt becomes an experiment

1. [Beyond AI](../client/src/ai/BeyondAI.tsx) sends a question or a creation request using the [typed client](../client/src/ai/api.ts).
2. The [Worker](../server/src/index.ts) validates the body, checks the KV pause flag and establishes guest and network limits. A [Durable Object](../server/src/ledger-object.ts) records reservations in SQLite.
3. The [provider](../server/src/workersai.ts) requests structured output. The [AI pipeline](../server/src/ai.ts) checks proposed actions and artifacts against the shared schemas and settles the reservation.
4. The [client agent](../client/src/ai/agent.ts) checks approval rules. The [workspace dispatcher](../client/src/agent.ts) can act only inside Beyond.
5. A [viewer](../client/src/ai/viewers/) renders the artifact. Diagrams use nodes and edges, scenes use three.js primitives, and mini-app formulas use a [restricted evaluator](../shared/src/formula.ts).

For the [orbit example](../JUDGES.md), AI supplies initial parameters. [Local physics code](../client/src/ai/viewers/simulation/physics.ts) computes acceleration and advances the state with fourth-order Runge–Kutta integration. The time step subdivides near fast, close passes. Changing the initial speed starts a new trajectory without another inference call.

## Storage and deployment

| Component | Responsibility |
| --- | --- |
| Browser | Guest apps and settings use local storage. The [layout store](../client/src/windows/storage.ts) also uses IndexedDB. Recent AI messages live in tab session storage. |
| Worker assets | The Vite build and model files ship from the same origin as the API. [Response headers](../client/public/_headers) limit network destinations, scripts and browser capabilities. |
| Adaption | The [deployment config](../server/wrangler.jsonc) selects `deepseek-v4.1-flash-1017` for chat, creation and vision. The [adapter](../server/src/adaption.ts) reuses the Workers AI prompts and reply checks. |
| Workers AI | Whisper for transcription, Llama Guard for moderation, and Gemma as the backup when Adaption refuses a request before doing work. |
| Durable Object and KV | SQLite tracks credit reservations. KV carries the operator’s AI pause flag. |
| D1 | [Community](../server/src/community/) stores shared creations, leaderboard entries and interactions. These are distinct from private guest app data. |

Merges to `main` trigger the production build for [ahmx.cc](https://ahmx.cc). The [GitHub checks](../.github/workflows/ci.yml) run independently. A successful build or health response alone does not demonstrate a successful model call.
