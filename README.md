<div align="center">

<a href="https://ahmx.cc"><img src="docs/media/banner.webp" width="100%" alt="Beyond — A spatial workspace in your browser"></a>

**[Launch Beyond](https://ahmx.cc)** · **[Judge’s guide](JUDGES.md)** · [Demo](docs/media/orbit.gif)

[![CI](https://github.com/ahmeddoesai/Beyond/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ahmeddoesai/Beyond/actions/workflows/ci.yml)

</div>

## Turn a question into an experiment

Ask **“Why does the Moon stay in orbit?”** Put the explanation beside your notes, open a model of Earth and the Moon, then change the starting speed of a satellite and watch its path bend.

Beyond runs in a browser tab. A webcam lets you move and resize windows with your hands. You can also use a mouse, keyboard or touch. The workspace supports English and العربية, including right-to-left layouts.

[![Blue Hour workspace with a Gravity lab note, calendar and five-minute timer](docs/media/workspace-live.webp)](https://ahmx.cc)

## Try it in a minute

1. [Launch Beyond](https://ahmx.cc) in desktop Chrome. Choose **Blue Hour** and open **Beyond AI** from the dock. Camera access is optional.
2. Select **Create → Simulation** and enter *A circular orbit around a star, centralMass 10000, radius 50, speed 14.14.*
3. Open the simulation and select **Circular orbit**, then **Ellipse**. Watch the circle stretch into an ellipse.

The model proposes the parameters. The [physics engine](client/src/ai/viewers/simulation/physics.ts) computes the path locally, so each adjustment works without another AI request.

<table>
<tr>
<td width="50%" valign="top"><a href="docs/media/scene-live.webp"><img src="docs/media/scene-live.webp" width="100%" alt="A blue Earth and silver Moon with a tilted orbit ring"></a><br><b>Inspect a 3D scene</b><br>Rotate the model to see how the orbit tilts.</td>
<td width="50%" valign="top"><a href="docs/media/orbit.gif"><img src="docs/media/ellipse-live.webp" width="100%" alt="A planet tracing an ellipse around a star"></a><br><b><a href="docs/media/orbit.gif">Watch the orbit demo ↗</a></b><br>A 14-second capture of the live simulation.</td>
</tr>
<tr>
<td width="50%" valign="top"><a href="docs/media/assistant-answer-live.webp"><img src="docs/media/assistant-answer-live.webp" width="100%" alt="A timer running while the assistant asks for approval to create a note"></a><br><b>Review a proposed action</b><br>Start a timer and decide whether to save a note.</td>
<td width="50%" valign="top"><a href="docs/media/bubbles-live.webp"><img src="docs/media/bubbles-live.webp" width="100%" alt="Colorful bubbles floating across a dark blue Arcade window"></a><br><b>Try the same input in Arcade</b><br>Pop bubbles with a fingertip or mouse.</td>
</tr>
</table>

[See the full gallery, including the prompts and Arabic layout →](docs/GALLERY.md)

## Find your way around

| To do this | Try this |
| --- | --- |
| Move a window | Pinch or drag the bar underneath. Pinch the window with both hands and pull apart to resize. |
| Find an app | Select **Home** or swipe an open hand up. Open Notes, Calendar, Reminders, Timer, Calculator or Whiteboard. |
| Clear the view | Turn off **Settings → Dock → Show dock**. The top Settings button brings it back. Adjust **Environment → Immersion** to change how much of your room is visible. |
| Ask for a visual | In Beyond AI, use **Create** for a diagram, chart, 3D scene, simulation or mini-app. Save a result to Studio to reopen it later. |
| Ask about an object | In Lens, choose a detected object to send a crop. **Send scene to AI** shares the wider still. |
| Play | Arcade includes Bubble Pop, Ping Pong, Air Basketball and Air Hockey. Community supports sharing creations and scores. |

## How it works

[![Browser and Cloudflare architecture showing local MediaPipe, the React workspace, Worker API and Workers AI](docs/media/architecture.webp)](docs/ARCHITECTURE.md)

| Source | What to look for |
| --- | --- |
| [client/src/gestures](client/src/gestures) · [windows](client/src/windows) | MediaPipe workers, landmark smoothing, pinch detection and React window controls |
| [client/src/ai](client/src/ai) · [viewers](client/src/ai/viewers) | Conversation, action approval, three.js scenes and interactive visualizations |
| [shared/src](shared/src) | TypeScript and Zod contracts, allowed actions, bounded artifacts and formula evaluation |
| [server/src](server/src) | Cloudflare Worker, Workers AI, SQLite Durable Object credit ledger, KV pause flag and community D1 database |

[Run locally](#run-locally) · [Architecture](docs/ARCHITECTURE.md) · [API contracts](docs/CONTRACTS.md) · [Privacy and quotas](docs/SECURITY_BUDGET.md) · [Test evidence](docs/TESTING.md)

## Run locally

Use Node 22 and npm. Run these commands from a terminal.

```bash
git clone https://github.com/ahmeddoesai/Beyond.git
cd Beyond
npm ci
npm run dev -w client
```

Open the URL Vite prints. This starts the interface and local tools. For hosted AI and Community, use the [deployed workspace](https://ahmx.cc). The client development server does not supply the Worker API.

<details>
<summary><b>Build and test</b></summary>

Install Chrome for Playwright. Run from the repository root after installing dependencies.

```bash
npm run check
npm run lint -w client
npm run build -w client
npm run test:browser -w client -- --trace off
```

For a local Worker, build the client first. If you do not already have a local variables file, copy the template. Keep local development values private.

```bash
cp -n server/.dev.vars.example server/.dev.vars
(cd server && npx wrangler d1 migrations apply beyond-community --local)
npm run dev -w server
```

Use the address Wrangler prints. Workers AI requires a configured Cloudflare binding and can consume account usage. The automated checks use controlled inputs and can run without a live inference call.

</details>

## Privacy and limits

- **Camera and mic.** Hand and object detection run on the device. Image questions send a selected crop or still. Hold the mic to talk, or tap to start and tap again to finish dictating. The manual recording limit is 30 seconds. Press Escape to cancel.
- **Voice Activation.** Off by default, in Settings → Beyond AI. Say “Beyond”, or a wake word you choose there, and your question; the answer appears as text and visuals, never aloud. The wake word is detected on the device. What you say from “Beyond” on, with up to a second before it, is sent for transcription and an answer. A word mistaken for “Beyond” can send that sentence too. Listening stops when you turn it off, leave the workspace or hide the tab. First use downloads about 67 MB of speech models.
- **Storage.** Guest work stays in this browser. Clearing site data can erase it. Community posts are public. Hosted AI receives submitted questions and relevant context.
- **Input quality.** A hand partly outside the camera frame can cause cursor jumps or missed pinches. Try a lower **Reach** setting or use the mouse. Silent mouth shortcuts are experimental.
- **AI availability.** The judging build has no daily credit cap, but the operator can pause AI at any time. Model answers can be wrong. The workspace checks sensitive actions before execution. [See exactly what is shared and metered.](docs/SECURITY_BUDGET.md)

## Project history and credits

Created by [Ahmed Ragab Mekawy (AHM3D)](https://ahm3d.app/). Claude Code and OpenAI Codex assisted with planning, implementation, tests and documentation. Development began on 20 December 2026 before the ForgeHacks build window opened. [Review the timeline and commit evidence.](JUDGES.md#authorship-and-timing)

The workspace uses React, Vite, TypeScript, Zod, three.js, Lucide and Inter. MediaPipe powers local vision. Adaption runs hosted chat, creation and vision; Cloudflare Workers AI runs transcription, moderation and the backup model. The environment wallpapers were generated with OpenAI image generation. See [dependency notices](client/public/licenses), [tracking notices](client/public/tracking) and the [project icon](client/public/icon.svg).
