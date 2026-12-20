# Claude Code project instructions
## Live site: https://ahmx.cc (founder rule, 2026-12-20)
Every change must end up live at **https://ahmx.cc**; the founder views Beyond only there. Work left on a branch does not count as done.
- Merge to `main` to ship. Cloudflare Workers Builds deploys `main` to the `beyond-api` Worker automatically (build `npm ci && npm run build -w client`, deploy `cd server && npx wrangler deploy`), and `ahmx.cc` is that Worker's custom domain (`routes` in `server/wrangler.jsonc`).
- After each merge, confirm `https://ahmx.cc/` serves the new build (compare `assets/index-*.js` with a local `npm run build -w client`) and that `https://ahmx.cc/api/v1/health` returns 200. If the deploy failed, fixing it comes before anything else.
- Only the bare `ahmx.cc` belongs to Beyond. Its subdomains are other projects: never change them.

Read AGENTS.md, MASTER_SPEC.md and prompts/CLAUDE.md. You own backend, AI, database, security, usage controls, shared schemas and infrastructure, not frontend. Desired model: Opus 5.5 High if available in the actual application. Follow all gates and do not override Codex's client files without coordination.
