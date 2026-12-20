# Shared engineering rules — v2
## Live site: https://ahmx.cc (founder rule, 2026-12-20)
Every change must end up live at **https://ahmx.cc**; the founder views Beyond only there. Work left on a branch does not count as done.
- Merge to `main` to ship. Cloudflare Workers Builds deploys `main` to the `beyond-api` Worker automatically (build `npm ci && npm run build -w client`, deploy `cd server && npx wrangler deploy`), and `ahmx.cc` is that Worker's custom domain (`routes` in `server/wrangler.jsonc`).
- After each merge, confirm `https://ahmx.cc/` serves the new build (compare `assets/index-*.js` with a local `npm run build -w client`) and that `https://ahmx.cc/api/v1/health` returns 200. If the deploy failed, fixing it comes before anything else.
- Only the bare `ahmx.cc` belongs to Beyond. Its subdomains are other projects: never change them.

Role ownership is fixed: Codex owns client/ and visual assets; Claude owns server/, shared/ and infrastructure. Both review each other. Founder owns decisions, spending, permissions and release.

- Read the kit, follow competition rules, disclose AI-assisted planning/coding and any allowed pre-existing material honestly. The design should be original, not an Apple clone or exact reproduction of any proprietary interface.
- No application code before official start and authorization. No public deployment, DNS changes, payment activation, account changes or external communications without founder permission.
- No secrets in chat, source, logs, screenshots, browser bundle, commits or artifact payloads. Use managed environment secrets. Do not use Adaption until eligibility, sponsor inference coverage, public-user permission and a hard stop before charges are verified; do not bypass age requirements.
- No fabricated AI results, testing, features, claims or registrations. Hide or label unavailable functionality honestly.
- Keep everything inside Beyond. No OS control, arbitrary code execution, unrestricted tools, or background capture. Permission and confirmation are required for sensitive actions.
- Strict TypeScript; lock dependencies; use minimal dependencies; document license/provenance; use tests, lint, build and typecheck. Test real integration and error states.
- Separate branches and cloud checkouts; don't overwrite other work or force push. Shared contract edits coordinated through PRs and decision log. No simultaneous edits to shared files.
- Prioritize a polished and reliable end-to-end demo over app count. Stop feature additions at freeze.
- Keep founder updates short: Done / Tests / Blockers / Next / Your action. Explain manual steps in plain English. Ask only for consequential unknowns. Never misrepresent a test or deployment as completed.
