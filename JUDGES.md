# Beyond · Judge’s guide

[Launch Beyond](https://ahmx.cc) · [Watch the orbit demo](docs/media/orbit.gif) · [Architecture](docs/ARCHITECTURE.md) · [Test evidence](docs/TESTING.md)

**Can a browser turn a question into an experiment you can manipulate?** Try changing one number in a live orbit. A webcam adds hand controls. A mouse works for the entire walkthrough.

## A two-minute walkthrough

| Time | Try this | Look for |
| --- | --- | --- |
| 0:00 | Choose **Blue Hour** and click **Launch Experience**. You can decline the camera prompt. | Open Notes and Timer from the dock. Drag a window by the bar underneath it. |
| 0:20 | Open **Beyond AI** and ask *Start a five minute timer. Draft a note titled Orbits with one sentence on why the Moon stays in orbit.* | The timer can start immediately. Review the proposed note and choose whether to save it. |
| 0:50 | In **Beyond AI → Create → Simulation**, paste the prompt below. Open the result and maximize it. | Check the starting values. The simulation draws its path as it runs. |
| 1:30 | Select **Circular orbit**, then **Ellipse**. Watch the **Start speed** value. | The near-circle becomes an ellipse. The controls update a local physics model without a new AI request. |

> A circular orbit around a star, centralMass 10000, radius 50, speed 14.14.

Here `centralMass` is the gravitational parameter μ = GM, in m³/s². With μ = 10,000 and r = 50 m, circular speed is √(μ/r) ≈ 14.14 m/s. The ellipse preset increases the starting speed by 25%. **Playback speed** only changes how quickly time passes. Use **Start speed** to change the orbit.

[![Fourteen seconds of the live orbit simulation tracing an ellipse](docs/media/orbit.gif)](docs/media/ellipse-live.webp)

*Screen recording from the deployed app. Automated pointer input selected the orbit presets. [Still image](docs/media/ellipse-live.webp) · [Physics implementation](client/src/ai/viewers/simulation/physics.ts) · [Tests](client/src/ai/viewers/simulation/physics.test.ts)*

## Optional webcam check

1. Enable the camera using the top bar. Keep your fingertips and wrist visible. In **Settings → Hands**, turn on the hand skeleton for visual feedback.
2. Pinch thumb and index finger to click. Pinch and hold the lower bar to move a window. Pinch the window with both hands and pull apart to resize.
3. If the cursor jumps near the edge, reduce **Reach** so less physical movement covers the screen. If tracking drops, switch to the mouse. For an unobstructed view, turn off **Settings → Dock → Show dock**. The top Settings button restores it.

## If a service is unavailable

The judging build has no daily credit cap, but network availability and the operator's pause switch can still affect AI. You can still arrange windows, draw on Whiteboard and play Bubble Pop. [This gallery](docs/GALLERY.md) shows actual responses from earlier runs, including the prompt labels provided to the diagram model. Generated explanations may contain mistakes.

## What was built

- The [hand engine](client/src/gestures/engine.ts) translates local hand landmarks into pointer events used by existing app controls.
- The assistant returns [structured actions](shared/src/actions.ts) and [visual data](shared/src/artifacts.ts). Browser code validates and renders the data. The model cannot supply executable JavaScript.
- A [server-side ledger](server/src/ledger.ts) checks guest, network and global credit allowances before a model call. [Limitations](docs/SECURITY_BUDGET.md) include moderation outside that ledger.

## Authorship and timing

Ahmed Ragab Mekawy directed the project. Claude Code and OpenAI Codex assisted with planning, implementation, testing and documentation. The environment artwork used OpenAI image generation. The runtime uses MediaPipe for local vision and Cloudflare Workers AI for hosted inference.

Work began on **20 December 2026 before the 21:00 UAE ForgeHacks opening**. The planning kit, schemas, Worker and early workspace predate that cutoff. See the [planning commit](https://github.com/ahmeddoesai/Beyond/commit/ea6ae38), [schema commit](https://github.com/ahmeddoesai/Beyond/commit/e50f76b), and [early workspace](https://github.com/ahmeddoesai/Beyond/commit/46c667d). Later work includes [microphone cancellation and AI safeguards](https://github.com/ahmeddoesai/Beyond/pull/20) and [dock visibility](https://github.com/ahmeddoesai/Beyond/pull/21) on 24 December. The history includes pre-event development and does not establish eligibility for any event.
