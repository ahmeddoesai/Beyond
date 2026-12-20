# Beyond

**Beyond the screen.** A spatial workspace that runs in the browser: floating windows you move with hand gestures, voice, mouse or keyboard, and an assistant that turns questions and camera snapshots into interactive diagrams, charts, 3D scenes and safe mini-apps.

Built for ForgeHacks December 2026 (Open Innovation). Status: early development.

## Layout
| Path | Owner | What |
|------|-------|------|
| `shared/` | Claude | Versioned wire schemas (zod) shared by client and server |
| `server/` | Claude | API (not started) |
| `client/` | Codex | Web app (not started) |
| `docs/` | both | Planning kit, contracts, decisions, handoff |

## Develop
Node 22+.
```
npm ci
npm run check   # typecheck + tests
```

## AI assistance
This project is built with AI coding agents (Claude Code and Codex) directed by the founder. The planning documents in this repo were written before the event; all code was written during it. See `docs/DECISIONS.md`.
