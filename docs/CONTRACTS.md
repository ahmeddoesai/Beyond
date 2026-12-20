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
