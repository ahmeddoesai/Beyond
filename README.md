# Beyond

**Beyond the screen.** A browser workspace with movable windows, local apps and optional hand tracking. An on-device assistant is available on supported browsers with a compatible model already installed.

Built for ForgeHacks December 2026 (Open Innovation). Status: early development.

## Layout
| Path | Owner | What |
|------|-------|------|
| `shared/` | Claude | Versioned wire schemas (zod) shared by client and server |
| `server/` | Claude | API (not started) |
| `client/` | Codex | [Browser workspace](client/README.md) |
| `docs/` | both | Planning kit, contracts, decisions, handoff |

## Develop
Node 22+.
```
npm ci
npm run check   # typecheck + tests
```

## AI assistance
This project is built with AI coding agents (Claude Code and Codex) directed by the founder. Planning and implementation began before the build window opened on December 20, 2026 at 21:00 UAE time. The frontend started at approximately 15:13 UAE time that day. Any event submission should identify the additional work completed during the event. See `docs/DECISIONS.md`.
