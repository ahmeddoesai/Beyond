# Zero-cost and privacy policy
No additional paid spend; no card, auto-topups or subscriptions enabled without founder approval. Existing credits displayed in user's Adaption dashboard (~1,000) are not verified spendable inference credit. Provider age eligibility, guardian-managed use, sponsor terms, public end-user permission, credit expiry, inference coverage and provider-side hard cutoff are unresolved. Do not call Adaption until cleared; no workarounds to age rules. Browser-local fallback must be tested; no guarantee it runs fast on every device.
- Server-only secrets; use proper managed secret storage. Never commit keys. Redact logging. No request for secrets in chat.
- Local camera processing default. Explicit per-mode permissions, no frame transfer in Private, local camera/mic stop and visible indicators. Screen sharing selected by user only. No background capture/recording. Explain external model processing when enabled.
- Validate all input/output, allowlist actions and artifact schemas, prevent XSS/CSRF where applicable, enforce ownership/auth/roles, rate limiting, request bounds, idempotency, quota reservations, emergency kill switch. Prevent arbitrary code execution. Treat model output and retrieved documents as untrusted.
- No storing images or conversation payloads by default; export/delete data and opt-in memory. Guest local settings are user-clearable.
- Public community publication and leaderboards deferred until moderation, permissions and privacy ready.
- Payments deferred. Price/credits provisional; do not build live checkout or imply financial returns.
