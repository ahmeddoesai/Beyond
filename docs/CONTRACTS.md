# Shared contracts proposal, v1
Claude owns schema definition; Codex reviews and consumes. These are proposed internal endpoints, not Adaption provider APIs. Establish schemas before parallel work. Keep fixture responses in tests only.

Endpoints:
- POST /api/v1/ai/chat: messages, mode, allowed workspace context, locale; bounded sizes.
- POST /api/v1/ai/vision: one consented image, question, mode; validate dimensions/type/size; no background upload.
- POST /api/v1/ai/create: description, artifact kind, optional bounded context.
- GET /api/v1/usage: current session/account's allowance and usage.
- GET/PUT /api/v1/workspace: authenticated optional sync, version checking.
- POST /api/v1/admin/disable-ai: verified admin only; audit change.

Envelope: requestId, schemaVersion, text, optional actions[], optional artifacts[], usage if authoritative. Stable errors: invalid_input, auth_required, quota_exceeded, provider_unavailable, unsupported_device, timeout, cancelled, blocked_action.
Workspace record: version, windows[{id,appId,x,y,w,h,z,minimized}], theme, dock, camera preference, performance/gesture settings.
Action: id, allowlisted type, bounded payload, confirmationRequired; trusted dispatcher checks capabilities and permissions independent of model output. Examples open_app, move_window, set_theme, create_note, save_artifact. Sensitive operations always prompt and support explicit approval.
Artifact: version, kind (diagram/chart/scene/simulation/mini_app), title, data; schema-specific bounds for nodes, series, primitives, controls, formulas, visual complexity. Use validated declarative renderers. No arbitrary JS/HTML, eval, external URLs, secrets, executable downloads or untrusted network.
Provider adapter: capabilities, request, cancellation, measured usage, safe error mapping. JSON first; streaming only after working flow. On-device adapter conforms to same envelope. Feature-detect, fail clearly.
Credit ledger: server-side authoritative; atomic reserve -> call -> reconcile; idempotency, concurrency tests; global hard cap and emergency disable. Uncertain billing retains conservative reservation. Provider hard stop must be verified before public inference. Guest limits via session and abuse throttles; no client-side authoritative balances.

## Hosted AI on Workers AI (Claude, 2026-12-20, branch claude/ai-workers)
Engine name in responses: `"Workers AI"`. Endpoints and envelopes are unchanged except as noted; all additions are optional.
- `WorkspaceContext` (chat and vision) gains optional `windows: [{ id, appId }]` (max 30; lets the assistant close/move a specific window) and `timeZone` (IANA, e.g. `"Asia/Dubai"`). The server formats "now" in that zone for relative dates ("tomorrow 7pm"); unknown zones fall back to UTC. Send both from the client.
- `POST /api/v1/ai/transcribe`: body `TranscribeRequest` (`audio.mimeType` container only: webm/ogg/mp4/wav/mpeg; `audio.dataBase64` up to 2 MB), reply `TranscribeResponse` `{ requestId, schemaVersion, text, engine }`. `text` can be `""` for silence. Errors as for the other AI routes; `unsupported_device` when the provider has no speech to text (Adaption).
- Chat (`/ai/chat`, any mode) may return `actions` and at most one `artifact`; it plans multi-step tasks as an ordered action list (e.g. `create_note` then several `add_reminder`). Run actions in order; `requiresConfirmation()` still decides prompts. `show_artifact` refers to an artifact id in the same response.
- `add_reminder.due` is local wall-clock time without a zone (`"2026-12-21T19:00"`), `add_event.date`/`time` likewise local.
- `/ai/create` always returns exactly one artifact of the requested kind or an error (`provider_unavailable`, retryable) after one server-side repair attempt.
- Scene units (renderers must match; this is what the model is told): y up, metres, `position` is the centre; at scale `[1,1,1]` every shape fits a 1x1x1 cube: sphere diameter 1, cylinder and cone upright along y with the cone tip up, torus lying flat (ring in the XZ plane), plane a flat 1x1 square on the ground (XZ). `scale` is the size along x, y, z; `rotation` is Euler XYZ in radians.
- Mini-app toggles count as 1/0 in formulas.
- Server helper for the community feature: `moderate(env, text)` in `server/src/moderation.ts` returns `{ safe, categories }` (Llama Guard codes `S1`..`S14`), fail-closed (`unavailable`, `too_long` over 8,000 chars). It is not metered by the ledger; meter it (about 1-2 credits per post) when you call it.
