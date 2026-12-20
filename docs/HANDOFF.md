# Handoff notes

## Latest: Claude, deploy (2026-12-20)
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
