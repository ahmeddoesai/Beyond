# Next session: where Beyond stands and what to do next

> Historical record. For the current implementation, see the [project overview](../README.md), [architecture](ARCHITECTURE.md) and [verification notes](TESTING.md).


Written 2026-12-20 by Claude Code at the end of a long session, for whoever continues (a new Claude Code session or a human).

## The founder's vision (verbatim intent)
Beyond — Beyond the screen. An AI-powered spatial computing platform inspired by Apple Vision Pro that anyone can use with an ordinary computer, webcam and browser.
- **Design:** Vision Pro-inspired liquid glass; floating, movable, resizable windows; interactive spatial workspace; desktop-style apps; **everything customisable**; adaptive performance. More unique than a bottom taskbar (dock can be left/right/top/bottom).
- **Hands:** always on (no "enable gestures" step); **both hands**; much more stable than the founder's reference demo; pinch, swipe, air drawing, interacting with apps.
- **Beyond AI:** AI-driven like OpenAI's *Skydive* (real-time computer use: you talk or type and it operates the workspace while you watch and can interrupt). Voice, text and camera input; ask anything; AI-generated interactive diagrams, 3D models, simulations, functional mini-apps; camera intelligence that understands real objects. No user API keys; free for users (Cloudflare Workers AI free allocation).
- **Apps:** Calendar, Notes, Calculator, Whiteboard, Reminders (+ Timer, Studio).
- **Beyond Arcade:** real playable gesture games: Ping Pong, Air Basketball, others (Bubble Pop, Air Hockey). **No laser games.**
- **Community Hub.** Plans: Free / Plus AED 19 / Pro AED 49 (provisional, not on sale).
- The founder liked the liquid glass and the *animated arrows* of a reference project (ai-interactive-interface by Volvex AI) but not its layout. Its license is personal-use only: **never copy its code or assets**; Beyond's code is written from scratch.

## Rules that still apply
- Read AGENTS.md, CLAUDE.md, docs/DECISIONS.md. Claude owns backend, AI, security **and now the frontend** (founder instruction).
- No secrets anywhere in git/logs/chat. The Adaption key lives only in Cloudflare secrets and a local, git-ignored `server/.dev.vars` (not in a fresh container).
- Budget AED 0: no payments, no paid plans. Ask before DNS changes. Ask before deploying production unless the founder already approved that specific deploy.
- No fake AI results, tests or claims. Label unavailable features honestly.
- Keep replies to the founder **very short and plain** (they asked for this). They want work merged into `main`.
- Commit trailers: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and the session line.

## State of the code (main, after PRs 7 and 8)
Everything from the ten agent branches is merged into `main` and wired into the shell:
- Spatial shell (`client/src/gestures/`, `camera.ts`, `quality.ts`, `registry.ts`, `preferences.ts`, `Settings.tsx`, `Workspace.tsx`, `windows/`): always-on two-hand tracking, visionOS chrome, dock on any edge with pinned apps, Home grid, passthrough + immersion, adaptive performance, full customisation.
- Beyond AI: server on Workers AI (`server/src/workersai.ts`, `moderation.ts`), client app (`client/src/ai/`), action executor (`client/src/agent.ts`) with the AI cursor; creations open in the viewer window (`client/src/viewer.tsx`) with Share to Community; diagrams and mini-apps can be saved to Studio (`client/src/studio/save.ts`).
- Apps: Calendar, Reminders (+ due alerts), Whiteboard (two-hand air drawing), Lens, Community, Plans, Arcade (Ping Pong, Air Basketball, Bubble Pop, Air Hockey).
- Checks at merge: 308 unit tests, lint, build, 15/15 Playwright (incl. Beyond AI driving the workspace with a mocked model).

## What is left
1. **Deploy** (see below). Then verify live: one real call per AI endpoint (chat, vision, create, transcribe) and compare the Workers AI usage graph with the ledger; check Gemma accepts the JSON schema (the provider falls back to json_object on retry).
2. **D1:** create `beyond-community`, put its id in `server/wrangler.jsonc`, apply `server/migrations` (remote).
3. **Real-camera tuning** on the demo laptops: pinch thresholds, smoothing, reach, basketball throw feel.
4. Arcade games should submit scores to the Community leaderboards (`submitScore` in `client/src/apps/community`), within `GAME_SCORE_MAX`.
5. Nice to have: Turnstile for Community posts; Studio could reuse the new DiagramView/MiniAppView; the old `client/src/studio` Diagram/MiniApp components could then go.

## Deploying
- Live: https://ahmx.cc (custom domain of the `beyond-api` Worker, also at beyond-api.mekawyahmed-hq.workers.dev) serves the current `main` build with Workers AI (chat, create and vision checked live 2026-12-20) and the Community D1 database. This is the link to share.
- Preview (stale, no AI; README no longer links it): `beyond-preview` Worker at https://beyond-preview.mekawyahmed-hq.workers.dev serves one pinned commit of the client build from this repo (`deploy/glass/` on branch `claude/eloquent-cannon-isfq5r`) through raw.githubusercontent.com; no bindings. To update: put the new `client/dist` files (minus `_headers`, `.wasm`, `.task`) in `deploy/glass/`, push, and redeploy the tiny Worker with the new commit SHA (Cloudflare MCP `execute`).
- The container can't reach api.cloudflare.com, and the Cloudflare Browser Rendering quota ran out for the day, so uploading production assets from here is hard. **Best path:** the founder installs the "Cloudflare Workers and Pages" GitHub app on this repo (https://github.com/apps/cloudflare-workers-and-pages/installations/new → only the Beyond repo); then create a Workers Builds repo connection + trigger for `beyond-api` via the API (`/accounts/{id}/builds/...`), build command `npm ci && npm run build -w client`, deploy command `cd server && npx wrangler deploy`, root `/`, branch `main`.
- Production also needs: Workers AI binding (in wrangler.jsonc from `claude/ai-workers`), a real D1 database `beyond-community` (create it, apply `server/migrations`, put its id in wrangler.jsonc). Keep secrets with `keep_bindings`/wrangler as before.

## Repo About box (proxy blocked the API)
Description: "A workspace in your browser that you can steer with your hands. Movable windows, local apps and a small studio, in English and Arabic." — Website: https://ahmx.cc — Topics: hand-tracking mediapipe react typescript cloudflare-workers gesture-control arabic hackathon.
