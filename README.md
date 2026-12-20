<div align="center">

<a href="https://beyond-api.mekawyahmed-hq.workers.dev"><img src="docs/media/logo.svg" width="96" height="96" alt="Beyond logo"></a>

# Beyond

### A workspace in your browser that you can steer with your hands.

Movable windows, local apps and a small studio, set over three living scenes.<br>
Point and pinch through your webcam, or use mouse, touch and keyboard. In English and Arabic.

[![Live demo](https://img.shields.io/badge/live_demo-open_Beyond-ff8a3d?style=for-the-badge&logo=cloudflare&logoColor=white)](https://beyond-api.mekawyahmed-hq.workers.dev)
[![Checks](https://img.shields.io/github/actions/workflow/status/mekawyahmedhq-lab/Beyond/ci.yml?branch=main&style=for-the-badge&label=checks&logo=githubactions&logoColor=white)](https://github.com/mekawyahmedhq-lab/Beyond/actions/workflows/ci.yml)
[![ForgeHacks December 2026](https://img.shields.io/badge/ForgeHacks-Dec_2026-7a59ee?style=for-the-badge)](https://forgehacks-december-2026.devpost.com)

<a href="https://beyond-api.mekawyahmed-hq.workers.dev"><img src="docs/media/hero.webp" width="100%" alt="The Beyond landing page over the Ember Peak scene"></a>

**[Try it live](https://beyond-api.mekawyahmed-hq.workers.dev)** · [Features](#features) · [A closer look](#a-closer-look) · [How it's built](#how-its-built) · [Run it](#run-it-locally) · [Status](#status)

</div>

## Features

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/windows.svg" width="44" alt=""><br>
<b>Windows, not tabs</b><br>
Notes, Calculator, Timer and Studio open as windows of frosted glass that let the scene through. Drag them, resize them from any edge, minimize or maximize. Your layout is still there after a reload.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/hands.svg" width="44" alt=""><br>
<b>Your hand is the pointer</b><br>
Turn the camera on, point with one finger and pinch to click or to drag a window by its title. Tracking runs in a Web Worker on your own device.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/studio.svg" width="44" alt=""><br>
<b>Studio</b><br>
Write a few steps and get a flow diagram whose arrows draw themselves in and pulse with light along the flow. Write a formula and get a calculator with two sliders. Export any project as JSON.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/languages.svg" width="44" alt=""><br>
<b>English and العربية</b><br>
Switch the whole interface to Arabic with a right-to-left layout. Pick a scene: Ember Peak, Blue Hour or Solar Dunes, with optional ambient sound made in the browser.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/privacy.svg" width="44" alt=""><br>
<b>Private by default</b><br>
Notes and layouts stay in your browser. The camera starts off, asks for video only and stops when you leave the tab. The page may only talk to its own server.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/accessibility.svg" width="44" alt=""><br>
<b>Works without hands too</b><br>
Everything has a mouse, touch and keyboard path. Arrow keys move a window, Shift with arrows resizes it and Enter maximizes it. High contrast and reduced motion are in Settings.
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/media/icons/ai.svg" width="44" alt=""><br>
<b>Honest AI</b><br>
The assistant appears only when Chrome reports a built-in model already on your device. Nothing downloads a model or calls a server without you asking.
</td>
<td width="50%" valign="top">
<img src="docs/media/icons/edge.svg" width="44" alt=""><br>
<b>One Worker at the edge</b><br>
The app and its API ship as a single Cloudflare Worker. AI calls have daily limits per guest, per network and overall, an atomic credit ledger and a kill switch.
</td>
</tr>
</table>

## A closer look

<table>
<tr>
<td width="50%"><img src="docs/media/workspace.webp" alt="Notes, Calculator and Timer windows over the Blue Hour scene"></td>
<td width="50%"><img src="docs/media/studio.webp" alt="Studio showing a flow diagram called Ship a feature over the Solar Dunes scene"></td>
</tr>
<tr>
<td align="center"><sub><b>Workspace.</b> Notes, Calculator and Timer over Blue Hour.</sub></td>
<td align="center"><sub><b>Studio.</b> A list of steps becomes a flow diagram with live arrows.</sub></td>
</tr>
</table>

<img src="docs/media/scenes.webp" width="100%" alt="The three scenes side by side: Ember Peak, Blue Hour and Solar Dunes">
<p align="center"><sub><b>Three scenes.</b> Ember Peak, Blue Hour and Solar Dunes, each with its own accent colour.</sub></p>

<table>
<tr>
<td width="46%"><img src="docs/media/mobile-arabic.webp" alt="Beyond in Arabic on a phone: the landing page and a note, laid out right to left"></td>
<td valign="middle">
<h3>بالعربية أيضًا</h3>
The interface flips to Arabic and lays out right to left, from the landing page to the window controls. It fits a phone screen and works with touch.
</td>
</tr>
</table>

## How it's built

```mermaid
flowchart TB
  subgraph device["Your device"]
    direction LR
    cam(["Webcam"]) -->|"frames stay here"| hands["Hand tracking<br/>MediaPipe in a Web Worker"]
    hands -->|"fingertip and pinch"| ui["React workspace<br/>windows, Studio, settings"]
    ui <--> store[("IndexedDB<br/>notes and layout")]
    ui -.->|"only if installed"| local["On-device model<br/>Chrome built-in AI"]
  end
  subgraph edge["Cloudflare Worker"]
    direction LR
    assets["Static app<br/>and security headers"]
    api["API v1<br/>validated with zod"] <--> ledger[("Durable Object<br/>credit ledger")]
    api --> kv[("KV<br/>kill switch")]
  end
  ui -->|"HTTPS"| assets
  ui -.->|"not wired yet"| api
  api -->|"reserve, call, settle"| llm["Adaption Labs<br/>hosted models"]
```

Every hosted AI request takes the same path:

1. The body is checked against the shared zod schema, with a size cap.
2. The kill switch in KV is checked.
3. Credits are reserved in one atomic step across three daily buckets: this guest (40), this network (120, keyed by a hashed IP) and everyone (500, about $0.50).
4. The model is called with a timeout.
5. The measured cost is settled, or the reservation is released if the provider failed. A retry with the same `requestId` is never charged twice.

[![React](https://img.shields.io/badge/React_19-20232a?style=flat-square&logo=react&logoColor=61dafb)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript_strict-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite](https://img.shields.io/badge/Vite-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-f38020?style=flat-square&logo=cloudflareworkers&logoColor=white)](https://developers.cloudflare.com/workers/)
[![Zod](https://img.shields.io/badge/Zod-3e67b1?style=flat-square&logo=zod&logoColor=white)](https://zod.dev)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-0097a7?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
[![Vitest](https://img.shields.io/badge/Vitest-6e9f18?style=flat-square&logo=vitest&logoColor=white)](https://vitest.dev)
[![Playwright](https://img.shields.io/badge/Playwright-2ead33?style=flat-square&logo=playwright&logoColor=white)](https://playwright.dev)

| Layer | What it uses |
|---|---|
| Interface | React 19, Vite, strict TypeScript, Lucide icons, Inter |
| Hands | MediaPipe Hand Landmarker (WebAssembly) in a dedicated Web Worker |
| Backend | Cloudflare Workers with static assets, a SQLite Durable Object and Workers KV |
| Contracts | zod schemas in `shared/`, used by both the client and the server |
| Quality | Vitest unit tests, Playwright browser tests, Oxlint and GitHub Actions on every push |

## Run it locally

You need Node 22 or newer.

```bash
npm ci
npm run dev -w client
```

Open the address Vite prints, start as a guest, open an app from the dock and drag its title.

To run the app and the API together, the way production does:

```bash
npm run build -w client
cp server/.dev.vars.example server/.dev.vars
npm run dev -w server
```

Everything is then served at http://localhost:8787. Hosted AI stays off until you put your own Adaption key in `server/.dev.vars`, which git ignores.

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
| ✅ | Workspace, windows, Notes, Calculator, Timer, Studio | Live |
| ✅ | English and Arabic, three scenes, contrast and motion settings | Live |
| ✅ | API: health, usage, limits, kill switch | Live |
| 🧪 | Hand tracking | Passes browser tests with a simulated camera. Accuracy with a real camera still needs checking on the demo hardware. |
| 🟡 | On-device assistant | Shows only in Chrome with a built-in model installed. |
| 🟠 | Hosted AI (chat, image, create) | Works with the real provider from a local server. From the live Worker the provider's firewall answers 403, so the API returns `provider_unavailable` and charges nothing. The app does not call it yet. |
| ⏳ | Accounts and cloud sync | Not built. The API answers `auth_required`. |

## Safety and privacy

- **Camera.** Off until you turn it on. Video only, no microphone. Capture stops when you exit or switch tabs. Frames go to a local worker one at a time and are never uploaded.
- **Your data.** Notes, layouts and Studio projects live in this browser. There are no accounts yet.
- **Locked-down page.** The Content Security Policy only allows scripts and connections from Beyond's own origin and blocks framing. The Permissions Policy turns off the microphone and location. One file, [`client/public/_headers`](client/public/_headers), sets these for development, preview and production.
- **AI spending.** Daily limits per guest, per network and overall, about $0.50 a day in total. Credits are reserved and settled atomically. A kill switch and a token-protected admin endpoint can stop AI at once.
- **Secrets.** Keys live only in Cloudflare secrets and a git-ignored `.dev.vars`. Logs record usage numbers, never prompts or answers.

## Project structure

```
.
├── client/   React workspace: windows, apps, Studio, hand tracking, assistant
├── server/   Cloudflare Worker: API, credit ledger, AI provider adapter
├── shared/   zod schemas and the formula parser, used by both sides
└── docs/     architecture, contracts, decisions, handoff notes, README media
```

More detail: [architecture](docs/ARCHITECTURE.md) · [API contracts](docs/CONTRACTS.md) · [security and budget](docs/SECURITY_BUDGET.md) · [testing](docs/TESTING.md) · [decisions](docs/DECISIONS.md) · [client notes](client/README.md)

## Roadmap

- [ ] Connect the workspace to the hosted AI once the provider accepts Worker traffic
- [ ] Tune pinch and drag with real cameras on the demo laptops
- [ ] Accounts and cloud sync for notes and layouts
- [ ] A custom domain

## Built for ForgeHacks

Beyond is an entry for [ForgeHacks December 2026](https://forgehacks-december-2026.devpost.com) (Open Innovation).

**AI assistance.** This project is built with AI coding agents (Claude Code and Codex) directed by the founder. Planning and implementation began before the build window opened on December 20, 2026 at 21:00 UAE time. The frontend started at approximately 15:13 UAE time that day. Any event submission should identify the additional work completed during the event. See [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Credits

- Scene wallpapers: generated with OpenAI image generation and encoded as WebP.
- Icons: [Lucide](https://lucide.dev) (ISC), in the app and in this README.
- Font: [Inter](https://rsms.me/inter/) via Fontsource (OFL 1.1).
- Hand tracking: [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) Tasks Vision and the Hand Landmarker model (Apache 2.0).
- License notices ship with the app in [`client/public/licenses`](client/public/licenses) and [`client/public/tracking`](client/public/tracking).
