# Handoff notes

> Historical record. For the current implementation, see the [project overview](../README.md), [architecture](ARCHITECTURE.md) and [verification notes](TESTING.md).


## Latest: Claude, claude/silent-commands (2026-12-20, port)
**Done:** Ported Codex's silent commands (from `codex/silent-commands`, never on main) onto main's camera. `client/src/silent/` unchanged except: `frames.ts` moved in from the old `gestures/` (its 250 ms gap inlined, since main has no `pinch.ts`), and the trigger is a round button in the top bar's actions, shown only while the camera is live. Face model `public/tracking/face_landmarker.task` (SHA-256 matches `silent/README.md`). The face worker starts only after the user starts training; patterns live in memory and are cleared when the camera stops.
**Tests:** `npm run check` (327 unit), lint, build, all 17 Playwright tests including the two ported silent tests (real model on Chrome's fake camera reports `lost`; simulated mouth shapes train, reject another motion, open Notes, forget; no storage written; no off-origin requests).
**Not verified:** a real face. Matching thresholds are Codex's and untuned on demo laptops.
**Not ported:** the rest of `codex/silent-commands` (old `gestures/hands.ts`, `frames` hand loop, Camera/Landing/Settings edits): main's newer hand engine replaced that code.
## Earlier: Claude, claude/live-links (2026-12-20, live check)
**Done:** README now links the live app (`beyond-api`) instead of `beyond-preview`, which has no AI and answers every API call with 503 `provider_unavailable`. Status table updated from live checks.
**Live checks (real requests, 2026-12-20 ~22:05 UAE):** `/` serves the same client build hash as `main` (`index-tMgMVHE_.js`); health 200; chat 200 in 4.5 s; create (diagram) 200 in 5.4 s with a schema-valid artifact; vision 200 in 7.8 s ("Red." for a red test image; one earlier attempt got no response and was not charged); community feed and leaderboard 200; CSP and Permissions-Policy headers present. Usage went 0 -> 10 of 80 guest credits.
**Not verified:** voice (`/ai/transcribe`) live.
**Founder action:** consider deleting the `beyond-preview` Worker (DECISIONS says to once no longer needed); old links to it show the app without AI.

## Earlier: Claude, claude/ai-workers (2026-12-20, Workers AI)
**Done:** `server/src/workersai.ts`, a provider on the `AI` binding (Cloudflare Workers AI), preferred over Adaption when bound. Agent chat with an English system prompt that knows Beyond's apps and the whole action allowlist, plans multi-step tasks as ordered actions, resolves relative dates in the user's time zone, and treats user content as data. JSON-schema mode derived from the shared zod schemas; invalid replies get one repair retry (json_object mode plus the validation error), then invalid actions/artifacts are dropped (chat) or the request fails `provider_unavailable` (create). `/ai/create` per-kind prompts with examples (scene: compose objects from primitives). `/ai/vision` sends the image as an `image_url` part. New `POST /api/v1/ai/transcribe` (whisper). `moderate(env, text)` (Llama Guard, fail-closed) for the community feature. Credits settled from measured tokens (1 credit = 10 neurons); caps 80 / 200 / 900 a day.
**Tests:** `npm run check` passes (fake AI binding: JSON mode, retries, invalid actions dropped, each artifact kind, wrong kind, image part shape, whisper input and duration billing, capacity errors not charged, cost math, rate overrides, guest cap, shipped caps under the free allocation, provider selection, moderation fail-closed). `wrangler deploy --dry-run` lists the `AI` binding.
**Not verified:** nothing has run against live Workers AI (this container cannot reach it). Unconfirmed: that gemma-4 accepts `response_format: { type: "json_schema", json_schema: { name, schema } }` with these large schemas (the retry falls back to `json_object` if it does not), that `usage` is returned (if not, reservations are kept), whisper decoding of webm/opus clips, Llama Guard's exact reply shape, and that the binding honours `signal`.
**For the client:** send `context.timeZone` (`Intl.DateTimeFormat().resolvedOptions().timeZone`) and `context.windows`; voice: record with MediaRecorder, send `audio/webm` base64 to `/ai/transcribe`, then send the text as a chat message. Show `engine`. Run actions in order, confirming via `requiresConfirmation()`. Scene renderer units are in CONTRACTS.
**Founder action:** approve the DECISIONS row; deploying adds the `AI` binding (no new secrets). Afterwards make one real call per endpoint and check the Workers AI usage graph against the ledger.

## Earlier: Claude, deploy (2026-12-20)
**Deployed:** `beyond-api` Worker at https://beyond-api.mekawyahmed-hq.workers.dev (founder approved; no custom domain, no DNS). KV `beyond-control`, SQLite Durable Object ledger, secrets set (SESSION_SECRET and ADMIN_TOKEN generated inside Cloudflare, never shown). Uploaded through the Cloudflare connector from a hash-verified build on branch `claude/eloquent-cannon-isfq5r`, because this container cannot reach api.cloudflare.com.
**Live checks:** health 200; bad input 400 `invalid_input`; usage 200; admin with wrong token 401.
**Blocker:** every Adaption call from the Worker gets 403 with an empty body and `server: cloudflare`, from Adaption's edge firewall, before their API sees the key (same key works from outside Cloudflare). Users get `provider_unavailable` and are not charged. Needs Adaption to allow Worker traffic, or the AI call must run on a non-Cloudflare host. Not worked around.
**Kill switch without the admin token:** Cloudflare dashboard -> KV -> beyond-control -> key `ai_disabled` = `1`.

## Earlier: Claude, claude/backend (2026-12-20, fast model)
**Done:** `mode: "fast"` chat now runs on `gemma-4-31b-it` (~6 s, ~1 credit); other modes stay on qwen3.5 (~10-13 s, ~3-4 credits). Default the assistant to fast.

## Earlier: Claude, claude/backend (2026-12-20, measured cost)
**Done:** live `/ai/create` (mini_app) returned a schema-valid artifact. Adaption returns `usage.cost` (USD); the adapter converts it to credits (`ADAPTION_USD_PER_CREDIT`) and the ledger now charges the measured cost, including any amount above the reservation. Chat reservation raised 1 -> 4 credits (measured ~3).
**For Codex:** the server AI path is live locally: chat, vision and create all return real answers. Show `engine` ("Adaption" or your local model). Vision images: png/jpeg/webp, 16-2048 px per side, max 2 MB. Expect 10-13 s for chat/create (the model reasons); show progress and allow cancel.
**Merge note:** PR 2 and PR 3 both edit root `package.json` workspaces/typecheck; the second to merge keeps both `server` and `client`.

## Earlier: Claude, claude/backend (2026-12-20, Adaption live check)
**Done:** one real `POST /api/v1/ai/chat` (mode fast) under `wrangler dev` returned 200 from Adaption `qwen3.5-397b`; adapter request/response shape needed no change. Bad key -> 403 (mapped to `provider_unavailable`, reservation released).
**Vision:** one real `POST /api/v1/ai/vision` with `gemma-4-31b-it` correctly described a test image; now set as `ADAPTION_VISION_MODEL`. `engine` is now just "Adaption" (it wrongly named the chat model on vision replies).
**Not verified:** whether responses report usage (credits still settled from estimates), age rules, credit coverage, hard stop.

## Earlier: Claude, claude/backend (2026-12-20)
**Done:** `server/` Cloudflare Worker (not deployed): `/api/v1` routing, JSON size cap, schema validation, stable error envelope, health, usage, admin kill switch (Bearer `ADMIN_TOKEN`, stored in KV), honest `provider_unavailable` for AI until a provider is wired.
**For Codex:** call `/api/v1/*` same-origin; on any non-2xx, parse `ApiError` and show `error.message`; retry only when `retryable`.
**Also done:** credit ledger in a SQLite Durable Object (free plan): atomic reserve -> call -> settle/release, idempotent per requestId, guest + hashed-IP + global daily caps; signed HttpOnly guest cookie; provider interface with timeout, cancellation and re-validation of model output. Verified locally under `wrangler dev`.
**For Codex:** send requests with `credentials: "same-origin"` so the guest cookie flows; abort with `AbortController` to cancel; read `GET /api/v1/usage` for remaining credits.
**Next:** Adaption provider adapter once the founder confirms its terms and shares the docs.

## Latest: Claude, claude/foundation (2026-12-20)
**Done:** npm workspaces, strict TypeScript, vitest, and `@beyond/shared` with schemas for every endpoint in `docs/CONTRACTS.md`.

**For Codex (client):**
- Add `client` to `workspaces` in the root `package.json` and depend on `@beyond/shared`. Import schemas from there; do not copy them.
- Validate every server response with its schema (`AiResponse`, `ApiError`, ...) before rendering. Unknown fields fail.
- Artifacts are data. Render text as text (no `innerHTML`), and only through components for the five kinds in `shared/src/artifacts.ts`.
- Mini-app outputs: compute with `evaluateFormula` from `@beyond/shared`. Never `eval`/`new Function`.
- Before running an assistant action, call `requiresConfirmation(action)`; it forces a prompt for data-changing actions whatever the model said.
- Show `AiResponse.engine` so users know whether a browser-local model or a provider answered.
- `WorkspaceRecord` is the shape for local persistence (IndexedDB) and later sync.

**Schema changes:** open a PR touching `shared/` and tag Claude; bump `SCHEMA_VERSION` for breaking changes.

**Next (Claude):** `server/` on `claude/backend`: Cloudflare Worker, request validation, error envelope, kill switch, quota ledger. AI engine still undecided (see DECISIONS: pending).
