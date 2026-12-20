# Instructions for either coding agent
## Live site: https://ahmx.cc (founder rule, 2026-12-20)
Every change must end up live at **https://ahmx.cc**; the founder views Beyond only there. Work left on a branch does not count as done.
- Merge to `main` to ship. Cloudflare Workers Builds deploys `main` to the `beyond-api` Worker automatically (build `npm ci && npm run build -w client`, deploy `cd server && npx wrangler deploy`), and `ahmx.cc` is that Worker's custom domain (`routes` in `server/wrangler.jsonc`).
- After each merge, confirm `https://ahmx.cc/` serves the new build (compare `assets/index-*.js` with a local `npm run build -w client`) and that `https://ahmx.cc/api/v1/health` returns 200. If the deploy failed, fixing it comes before anything else.
- Only the bare `ahmx.cc` belongs to Beyond. Its subdomains are other projects: never change them.

Read this entire kit. Determine your identity using the founder's session instruction, not filenames alone.

- Codex: follow prompts/CODEX.md; visual/frontend owner.
- Claude Code: follow prompts/CLAUDE.md; backend/AI owner.

Confirm your role, available model, build authorization, repository access and current latest commit. Read MASTER_SPEC.md and docs/CONTRACTS.md before touching anything. Identify blockers and next milestone briefly. Do not stall on nonessential questions; use agreed defaults. Never guess passwords, model identifiers, provider capabilities, API prices or organizer permissions.

## Founder copy/paste instruction
"Read every file in the attached Beyond v2 ZIP. Follow START_HERE.md, AGENTS.md and the prompt for your role. Codex owns frontend and visuals; Claude Code owns backend and AI. This supersedes all old instructions about role assignments. Use the requested model if available. Check the build gate; once I explicitly authorize implementation at the official start, work autonomously within your scope, coordinate through GitHub, test and report actual results."

## Start signal
When the verified competition period is open, founder may send "Start Beyond — implementation authorized." This authorizes scoped development, not paid services, external publication, provider usage contrary to terms or DNS changes. If the repo isn't yet available, Claude may create the previously approved private target repo only after confirming the founder's authorization and correct account.
