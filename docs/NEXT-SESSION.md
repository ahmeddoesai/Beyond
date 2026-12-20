# Next session: where Beyond stands and what to do next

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

## State of the code
- `main`: glass look, animated Studio arrows, polished README with screenshots, CI (typecheck + unit + lint + build + Worker dry run + Playwright), security headers file `client/public/_headers`.
- `claude/spatial` (pushed, **not yet merged**): the new spatial shell —
  - `client/src/gestures/`: `hand.ts` (per-hand tracker: One Euro smoothing, pinch hysteresis, swipes; tested), `engine.ts` (two-hand engine: cursors, hover highlight, pinch click, drag `[data-drag-handle] [data-grab] .bw-edge [data-hand-pointer]`, scroll, sliders, two-hand window resize, `beyond:swipe` events, skeleton), `store.ts` (`handsStore` for apps/games), `HandsLayer.tsx`, `hand.worker.ts` (2 hands, GPU→CPU fallback).
  - `client/src/camera.ts` (always-on camera, stops when hidden/left), `quality.ts` (adaptive performance), `registry.ts` (apps, icons, gradients), `preferences.ts` (all customisation fields, validated), `Settings.tsx` (sectioned settings), `Workspace.tsx` (status capsule, dock on any edge, Home grid, passthrough video + immersion slider, coach tips), `windows/` (visionOS chrome: grab bar + close under the window, corner arcs, spatial curve, fanned placement).
  - Shared contract additions in `shared/src/actions.ts` (add_reminder, add_event, set_timer, start_game, set_environment, set_dock, arrange_windows, show_artifact) and `shared/src/api.ts` (TranscribeRequest/Response).
  - All checks passed at commit 83583f5: 86 unit tests, lint, build, 15/15 Playwright.
- Ten parallel agent branches (each pushed when its agent finished; check with `git ls-remote origin 'claude/*'`):
  1. `claude/whiteboard` → `client/src/apps/whiteboard/` (`Whiteboard({ lang })`, canvas `data-hand-pointer`, two-hand air drawing).
  2. `claude/calendar-reminders` → `Calendar`, `Reminders`, `addEvent`, `addReminder`, `useReminderClock(onDue)` (`beyond:data-changed` events).
  3. `claude/arcade` → `Arcade({ lang, initialGame })`, `games` registry, Ping Pong (two-hand 2-player), Air Hockey, `GameProps`/`GameCard` types.
  4. `claude/arcade-games-2` → `basketball/` (`AirBasketball`, `basketballCard`) and `bubbles/` (`BubblePop`, `bubblesCard`): add both cards to the arcade registry.
  5. `claude/ai-workers` → server: Workers AI provider (`AI` binding, Gemma 4 26B default), agent chat with actions, create for all artifact kinds, vision, `/ai/transcribe` (whisper), credits = 10 neurons, caps guest 80 / IP 200 / global 900 per day (under the free 10k neurons), `moderation.ts` (Llama Guard).
  6. `claude/ai-app` → `client/src/ai/`: `BeyondAI` app (`BeyondAIProps { lang, video, act, openArtifact, context }`), agent loop with steps/approve/stop, push-to-talk voice, camera snapshot, speech output, `cursor.ts` `flyTo()`.
  7. `claude/viewers-2d` → `client/src/ai/viewers/{diagram,chart,miniapp}` (`DiagramView` with the signature animated arrows, `ChartView`, `MiniAppView`).
  8. `claude/viewers-3d` → `client/src/ai/viewers/{scene,simulation}` (`SceneView` with three.js — new dependency, `SimulationView`).
  9. `claude/lens` → `client/src/lens/` (`Lens({ lang, video })`, on-device object detection worker + model in `client/public/tracking/`).
  10. `claude/community` → server `/community/*` (D1 binding `DB`, placeholder database id), `shared/src/community.ts`, `client/src/apps/community/` (`Community({ lang, openArtifact })`, `shareArtifact`, `submitScore`), `client/src/apps/plans/` (`Plans({ lang })`).
  Each agent's final report (in the old session) lists exact exports. Read each branch's diff before merging; treat any branch you didn't watch as unreviewed.

## Integration plan (do on a branch from `claude/spatial`, e.g. `claude/integration`)
1. Merge agent branches one by one (`git merge --no-ff origin/claude/<x>`), resolving conflicts in `server/src/index.ts`, `server/wrangler.jsonc`, `shared/src/errors.ts`, `shared/src/index.ts`, `package-lock.json`.
2. App ids: add `calendar, reminders, whiteboard, arcade, lens, community, plans` to `client/src/windows/layout.ts` (`apps` + initial sizes) and `client/src/registry.ts` (icons, names, gradients); render them in `Workspace.renderApp` (lazy-load heavy ones).
3. Artifacts: an `ArtifactView` switch (diagram/chart/mini_app/scene/simulation) and an artifact window type (e.g. `viewer` app id holding the current artifact; or several viewer windows).
4. AI: replace the old on-device `assistant` with `BeyondAI`; implement `act(action, artifacts)` in the shell: open_app → manager.open; close_window/move_window/arrange_windows → manager; create_note → Notes store; add_reminder/add_event → the apps' programmatic APIs; set_timer → Timer; start_game → open Arcade with initialGame; set_environment/set_dock/set_theme → update prefs; show_artifact → open viewer. Call `flyTo()` on the target (dock icon / window) before each action. `context()` returns open apps + focused app + now/timezone.
5. Mount `useReminderClock` once; show a glass toast + chime.
6. Lens and Beyond AI get the passthrough `video` element.
7. Community: `openArtifact` → viewer; add Share buttons in viewers and score submission in games.
8. Run `npm run check`, `npm run lint -w client`, `npm run build -w client`, Playwright (`npm run test:browser -w client`, or with a local config pointing Chromium at `/opt/pw-browsers/chromium`), fix, screenshot, then PR → merge to `main`.

## Deploying
- Live: `beyond-api` Worker at https://beyond-api.mekawyahmed-hq.workers.dev (older build; API works, hosted AI was blocked by Adaption). The founder approved updating the live site ("Update live site").
- Preview: `beyond-preview` Worker at https://beyond-preview.mekawyahmed-hq.workers.dev serves one pinned commit of the client build from this repo (`deploy/glass/` on branch `claude/eloquent-cannon-isfq5r`) through raw.githubusercontent.com; no bindings. To update: put the new `client/dist` files (minus `_headers`, `.wasm`, `.task`) in `deploy/glass/`, push, and redeploy the tiny Worker with the new commit SHA (Cloudflare MCP `execute`).
- The container can't reach api.cloudflare.com, and the Cloudflare Browser Rendering quota ran out for the day, so uploading production assets from here is hard. **Best path:** the founder installs the "Cloudflare Workers and Pages" GitHub app on this repo (https://github.com/apps/cloudflare-workers-and-pages/installations/new → only the Beyond repo); then create a Workers Builds repo connection + trigger for `beyond-api` via the API (`/accounts/{id}/builds/...`), build command `npm ci && npm run build -w client`, deploy command `cd server && npx wrangler deploy`, root `/`, branch `main`.
- Production also needs: Workers AI binding (in wrangler.jsonc from `claude/ai-workers`), a real D1 database `beyond-community` (create it, apply `server/migrations`, put its id in wrangler.jsonc). Keep secrets with `keep_bindings`/wrangler as before.

## Repo About box (proxy blocked the API)
Description: "A workspace in your browser that you can steer with your hands. Movable windows, local apps and a small studio, in English and Arabic." — Website: https://beyond-api.mekawyahmed-hq.workers.dev — Topics: hand-tracking mediapipe react typescript cloudflare-workers gesture-control arabic hackathon.
