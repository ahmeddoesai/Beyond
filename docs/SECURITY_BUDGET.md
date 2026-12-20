# Zero-cost and privacy policy
No additional paid spend; no card, auto-topups or subscriptions enabled without founder approval. Existing credits displayed in user's Adaption dashboard (~1,000) are not verified spendable inference credit. Provider age eligibility, guardian-managed use, sponsor terms, public end-user permission, credit expiry, inference coverage and provider-side hard cutoff are unresolved. Do not call Adaption until cleared; no workarounds to age rules. Browser-local fallback must be tested; no guarantee it runs fast on every device.
- Server-only secrets; use proper managed secret storage. Never commit keys. Redact logging. No request for secrets in chat.
- Local camera processing default. Explicit per-mode permissions, no frame transfer in Private, local camera/mic stop and visible indicators. Screen sharing selected by user only. No background capture/recording. Explain external model processing when enabled.
- Validate all input/output, allowlist actions and artifact schemas, prevent XSS/CSRF where applicable, enforce ownership/auth/roles, rate limiting, request bounds, idempotency, quota reservations, emergency kill switch. Prevent arbitrary code execution. Treat model output and retrieved documents as untrusted.
- No storing images or conversation payloads by default; export/delete data and opt-in memory. Guest local settings are user-clearable.
- Public community publication and leaderboards deferred until moderation, permissions and privacy ready.
- Payments deferred. Price/credits provisional; do not build live checkout or imply financial returns.

## Workers AI (proposed 2026-12-20)
- Hosted AI runs on Cloudflare Workers AI through the Worker's `AI` binding on the founder's account: no API key exists or is exposed, and users never bring keys or accounts.
- Free allocation: 10,000 neurons/day. On the Workers Free plan requests past it fail (users get `provider_unavailable`, not charged); on Workers Paid they would bill at $0.011 per 1,000 neurons. Beyond caps itself below the free allocation either way.
- Credits are measured, not estimated: neurons = prompt tokens x input rate + completion tokens x output rate (per-model table in `server/src/workersai.ts`, overridable with the `AI_NEURON_RATES` var); 1 credit = 10 neurons, rounded up per request. Unknown models are priced at the most expensive known rate. Whisper: 46.63 neurons per audio minute from the reported duration.
- Daily caps (wrangler vars): guest 80, hashed IP 200, global 900 credits = 9,000 neurons, under the 10,000 free neurons. Reservations (chat 4, vision 4, create 8, transcribe 2) are taken before the call and settled to the measured cost; unknown cost keeps the reservation. A test fails if the global cap ever reaches the free allocation.
- Not counted in the ledger: `moderate()` calls (the caller must meter them). Workers AI usage outside this Worker on the same account also shares the 10,000 free neurons.
- Logs: model id, neuron count, audio seconds and error codes only; never prompts, images, audio, transcripts or replies.
