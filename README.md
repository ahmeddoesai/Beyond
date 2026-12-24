<div align="center">

<a href="https://ahmx.cc"><img src="docs/media/logo.svg" width="96" height="96" alt="Beyond logo"></a>

# Beyond

### Spatial computing for everyone. Your hands, your voice, your camera. No headset.

An AI-powered workspace inspired by Apple Vision Pro that runs in any browser on an ordinary computer.<br>
Floating glass windows you move with your hands, an AI that operates the workspace for you, real apps and gesture games.

[![Live](https://img.shields.io/badge/live-open_Beyond-ff8a3d?style=for-the-badge&logo=cloudflare&logoColor=white)](https://ahmx.cc)
[![Checks](https://img.shields.io/github/actions/workflow/status/mekawyahmedhq-lab/Beyond/ci.yml?branch=main&style=for-the-badge&label=checks&logo=githubactions&logoColor=white)](https://github.com/mekawyahmedhq-lab/Beyond/actions/workflows/ci.yml)
[![ForgeHacks December 2026](https://img.shields.io/badge/ForgeHacks-Dec_2026-7a59ee?style=for-the-badge)](https://forgehacks-december-2026.devpost.com)

<a href="https://ahmx.cc"><img src="docs/media/workspace.webp" width="100%" alt="The Beyond workspace: Calendar, Notes and Timer windows of frosted glass floating over the Blue Hour environment, with a dock of round app icons on the left"></a>

**[Open Beyond](https://ahmx.cc)** · [Features](#features) · [A closer look](#a-closer-look) · [How it's built](#how-its-built) · [Run it](#run-it-locally) · [Status](#status)

</div>

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/hands.svg" width="44" alt=""><br>
<b>Both hands, always on</b><br>
The camera starts with Beyond and tracks both hands on your device. Pinch to click, pinch the bar under a window to move it, pinch a window with both hands and pull apart to resize it, sweep an open hand up for Home.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/windows.svg" width="44" alt=""><br>
<b>Vision Pro-style glass</b><br>
Floating windows of liquid glass with a grab bar and close button beneath them, turned slightly towards you like panes in a room. See your room through the camera, or turn up immersion to bring an environment around you.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/ai.svg" width="44" alt=""><br>
<b>Beyond AI drives Beyond</b><br>
Talk, type or show it something. It opens apps, writes notes, sets reminders and events, starts timers and games and arranges your windows while you watch its cursor, and it asks before saving anything. Free for users, with no API keys.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/create.svg" width="44" alt=""><br>
<b>Make anything</b><br>
Ask for a diagram and its arrows draw themselves in and pulse with light. Ask for a chart, a 3D model, a physics simulation or a working mini-app. Turn 3D models with two hands, then share them.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/arcade.svg" width="44" alt=""><br>
<b>Beyond Arcade</b><br>
Ping Pong (two players, a hand each), Air Basketball (pinch, flick, swish), Bubble Pop with both fingertips, and Air Hockey. No controller, no laser games.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/lens.svg" width="44" alt=""><br>
<b>Lens</b><br>
Recognises everyday objects live, on your device. Pinch one to ask Beyond AI what it is; only that one crop is sent.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/studio.svg" width="44" alt=""><br>
<b>Everyday apps</b><br>
Notes, Calendar, Reminders with chimes when they are due, a Whiteboard you draw on in the air with both hands, Calculator, Timer and Studio.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/community.svg" width="44" alt=""><br>
<b>Community Hub</b><br>
Share your creations, like other people's, and climb the Arcade leaderboards. Posts are moderated by AI and rate-limited.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/customise.svg" width="44" alt=""><br>
<b>Everything is yours</b><br>
Dock on the left, right, top or bottom, with the apps you choose. Accent colour, glass tint and blur, corners, spatial curve, hand sensitivity, steadiness and reach, adaptive performance. English and العربية, right to left.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/privacy.svg" width="44" alt=""><br>
<b>Private by design</b><br>
Video never leaves your device. The microphone is off until you hold the talk button or turn on Voice Activation, which listens on your device for the wake word, “Beyond” unless you change it. The page may only talk to its own server, and AI use is capped below the free daily allowance.
</td>
</tr>
</table>

## A closer look

<table>
<tr>
<td width="50%"><img src="docs/media/ai-diagram.webp" alt="A diagram of photosynthesis made by Beyond AI, with animated arrows, in a glass window"></td>
<td width="50%"><img src="docs/media/ai-scene.webp" alt="A 3D rocket made by Beyond AI, shown in a glass window next to the Beyond AI chat"></td>
</tr>
<tr>
<td align="center"><sub><b>Diagrams.</b> Beyond AI explains with live, flowing arrows.</sub></td>
<td align="center"><sub><b>3D models.</b> Built from shapes; orbit and zoom with your hands.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/arcade.webp" alt="Beyond Arcade with Ping Pong, Air Basketball, Bubble Pop and Air Hockey cards"></td>
<td width="50%"><img src="docs/media/home.webp" alt="Home: every app as a round glass icon floating over a blurred background"></td>
</tr>
<tr>
<td align="center"><sub><b>Arcade.</b> Gesture games, no controller.</sub></td>
<td align="center"><sub><b>Home.</b> Sweep an open hand up to see every app.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/media/settings.webp" alt="Settings: appearance with accent colours and sliders for glass, corners and spatial curve"></td>
<td width="50%"><img src="docs/media/hero.webp" alt="The Beyond landing page over the Ember Peak scene"></td>
</tr>
<tr>
<td align="center"><sub><b>Settings.</b> Look, environment, dock, hands, performance and more.</sub></td>
<td align="center"><sub><b>Start.</b> Launch, allow the camera once, and raise a hand.</sub></td>
</tr>
</table>

<img src="docs/media/scenes.webp" width="100%" alt="The three environments side by side: Ember Peak, Blue Hour and Solar Dunes">
<p align="center"><sub><b>Three environments.</b> Ember Peak, Blue Hour and Solar Dunes, or your own room through the camera.</sub></p>

<table>
<tr>
<td width="46%"><img src="docs/media/mobile-arabic.webp" alt="Beyond in Arabic on a phone: the landing page and the Home screen, laid out right to left"></td>
<td valign="middle">
<h3>بالعربية أيضًا</h3>
The whole interface flips to Arabic and lays out right to left, from the landing page to Home and every app. It fits a phone screen and works with touch.
</td>
</tr>
</table>

## How it's built

```mermaid
flowchart TB
  subgraph device["Your device"]
    direction LR
    cam(["Webcam"]) -->|"frames stay here"| hands["Hand tracking<br/>2 hands, MediaPipe worker"]
    cam --> lens["Lens<br/>object detection worker"]
    hands -->|"pinch, drag, swipe"| ui["React workspace<br/>windows, apps, Arcade"]
    ui <--> store[("Browser storage<br/>notes, layout, settings")]
  end
  subgraph edge["Cloudflare Worker"]
    direction LR
    assets["Static app<br/>and security headers"]
    api["API v1<br/>validated with zod"] <--> ledger[("Durable Object<br/>credit ledger")]
    api --> kv[("KV<br/>kill switch")]
    api <--> d1[("D1<br/>Community")]
    api -->|"reserve, call, settle"| wai["Workers AI<br/>Gemma 4 · Whisper · Llama Guard"]
  end
  ui -->|"HTTPS"| assets
  ui -->|"chat, voice, create, vision"| api
  lens -->|"one chosen crop"| api
```

Every hosted AI request takes the same path:

1. The body is checked against the shared zod schema, with a size cap.
2. The kill switch in KV is checked.
3. Credits are reserved in one atomic step across three daily buckets: this guest (80), this network (200, keyed by a hashed IP) and everyone (900). One credit is 10 Workers AI neurons, so the whole app stays under the free 10,000 neurons a day.
4. The model is called with a timeout; its JSON is validated, and only allowlisted actions and well-formed creations get through.
5. The measured cost is settled, or the reservation is released if the provider failed. A retry with the same `requestId` is never charged twice.

[![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript_strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![three.js](https://img.shields.io/badge/three.js-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-f38020?style=flat-square&logo=cloudflareworkers&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Workers AI](https://img.shields.io/badge/Workers_AI-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers-ai/)
[![Zod](https://img.shields.io/badge/Zod-3e67b1?style=flat-square&logo=zod&logoColor=white)](https://zod.dev)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-0097a7?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
[![Vitest](https://img.shields.io/badge/Vitest-6e9f18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev)
[![Playwright](https://img.shields.io/badge/Playwright-2ead33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev)

| Layer | What it uses |
|---|---|
| Interface | React 19, Vite, strict TypeScript, Lucide icons, Inter, three.js for 3D (loaded only when needed) |
| Hands and vision | MediaPipe Hand Landmarker (two hands) and Object Detector, each in its own Web Worker, GPU with CPU fallback |
| Hand engine | One Euro smoothing, pinch hysteresis, swipe detection, pointer events for any app, two-hand window resizing |
| AI | Cloudflare Workers AI: Gemma 4 for chat, vision and creation; Whisper for speech; Llama Guard for moderation |
| Backend | One Cloudflare Worker with static assets, a SQLite Durable Object, Workers KV and D1 |
| Contracts | zod schemas in `shared/`, used by both the client and the server |
| Quality | 308 Vitest unit tests, Playwright browser tests, Oxlint and GitHub Actions on every push |

## Run it locally

You need Node 22 or newer.

```bash
npm ci
npm run dev -w client
```

Open the address Vite prints, launch, allow the camera, and raise a hand. Mouse, touch and keyboard always work too.

To run the app and the API together, the way production does:

```bash
npm run build -w client
cp server/.dev.vars.example server/.dev.vars
npm run dev -w server
```

Everything is then served at http://localhost:8787. Beyond AI uses the Workers AI binding, which runs on Cloudflare; locally it reports that hosted AI is unavailable unless you run `wrangler dev --remote` with your own Cloudflare account.

### Checks

```bash
npm run check                    # strict typecheck and unit tests
npm run lint -w client           # Oxlint
npm run test:browser -w client   # Playwright in Chrome with a simulated camera
```

GitHub Actions runs all three, plus a production build and a Worker dry run, on every push and pull request.

## Status

| | Part | Where it stands |
|---|---|---|
| ✅ | Spatial shell, windows, dock, Home, customisation | Live |
| ✅ | Notes, Calendar, Reminders, Whiteboard, Calculator, Timer, Studio | Live |
| ✅ | Beyond Arcade: Ping Pong, Air Basketball, Bubble Pop, Air Hockey | Live |
| ✅ | Beyond AI on Workers AI | Live. Chat, diagram creation and image questions each answered a real request on 2026-12-20 (4.5 to 8 s). Voice transcription answered two real requests with synthetic speech on 2026-12-24 (about 2.3 s each). |
| ✅ | Community Hub | Live on its D1 database (feed and leaderboard respond). |
| 🧪 | Silent commands (mouth shortcuts) | Tested with Chrome's simulated camera: the real face model loads and runs on the device, and training and matching pass with simulated mouth shapes. Not yet tried with a real face, so reliability and false triggers are unknown. |
| 🧪 | Two-hand tracking | Tested with Chrome's simulated camera and simulated hands. Feel with a real camera still needs tuning on the demo laptops. |

## Safety and privacy

- **Camera.** It starts when you launch Beyond (the browser asks once) and stops when you switch tabs or leave. Hand tracking and Lens run on your device; video is never recorded or uploaded. Lens sends only the one crop you choose to ask about.
- **Microphone.** Used while you hold the talk button, then released. Voice Activation is off by default; when you turn it on, the microphone stays open while the workspace is visible, the wake word is detected on your device, and only what you say right after it (or a word mistaken for it) is sent for transcription and an answer. It stops when you turn it off, leave the workspace or hide the tab. Beyond stores no recordings.
- **Your data.** Notes, events, reminders, drawings, layouts and settings live in this browser. There are no accounts yet.
- **Locked-down page.** The Content Security Policy only allows scripts and connections from Beyond's own origin and blocks framing. [`client/public/_headers`](client/public/_headers) sets it for development, preview and production.
- **AI you can trust.** The AI may only use an allowlist of workspace actions, and anything that stores data asks you first. Community posts and names are checked by Llama Guard and rate-limited per guest and per network.
- **AI spending.** Daily limits per guest, per network and overall keep usage under Cloudflare's free allowance. Credits are reserved and settled atomically, and a kill switch can stop AI at once.
- **Secrets.** Keys live only in Cloudflare secrets and a git-ignored `.dev.vars`. Logs record usage numbers, never prompts or answers.

## Project structure

```
.
├── client/   React workspace: shell, hand engine, apps, Arcade, Beyond AI, viewers, Lens
├── server/   Cloudflare Worker: API, credit ledger, Workers AI provider, Community
├── shared/   zod schemas and the formula parser, used by both sides
└── docs/     architecture, contracts, decisions, handoff notes, README media
```

More detail: [architecture](docs/ARCHITECTURE.md) · [API contracts](docs/CONTRACTS.md) · [security and budget](docs/SECURITY_BUDGET.md) · [testing](docs/TESTING.md) · [decisions](docs/DECISIONS.md) · [next steps](docs/NEXT-SESSION.md)

## Roadmap

- [ ] Deploy straight from GitHub with Workers Builds, then verify Beyond AI and the Community on live Cloudflare
- [ ] Tune pinch, drag and throws with real cameras on the demo laptops
- [ ] Accounts, cloud sync and Turnstile for the Community
- [ ] Plans (Free, Plus AED 19, Pro AED 49): pricing is provisional and nothing is on sale

## Built for ForgeHacks

Beyond is an entry for [ForgeHacks December 2026](https://forgehacks-december-2026.devpost.com) (Open Innovation).

**AI assistance.** This project is built with AI coding agents (Claude Code and Codex) directed by the founder. Planning and implementation began before the build window opened on December 20, 2026 at 21:00 UAE time. The frontend started at approximately 15:13 UAE time that day. Any event submission should identify the additional work completed during the event. See [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Credits

- Environment wallpapers: generated with OpenAI image generation and encoded as WebP.
- Icons: [Lucide](https://lucide.dev) (ISC), in the app and in this README.
- Font: [Inter](https://rsms.me/inter/) via Fontsource (OFL 1.1).
- Hand tracking and Lens: [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) Tasks Vision with the Hand Landmarker and EfficientDet-Lite0 models (Apache 2.0).
- 3D: [three.js](https://threejs.org) (MIT).
- AI models run on [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/) under their own licences.
- License notices ship with the app in [`client/public/licenses`](client/public/licenses) and [`client/public/tracking`](client/public/tracking).

## Creator

Created by [Ahmed Ragab Mekawy (AHM3D)](https://ahm3d.app/). See the [official portfolio](https://ahm3d.app/projects) for more projects.
