# Two-agent collaboration

> Historical record. For the current implementation, see the [project overview](../README.md), [architecture](ARCHITECTURE.md) and [verification notes](TESTING.md).

Private repository target: mekawyahmedhq-lab/beyond. Founder approval and official start required before creation. Verify actual access. For cloud sessions use independent checkouts and persistent Git pushes; don't assume shared filesystem.
- Claude first: claude/foundation -> initial scaffolding, shared schema, tooling. Review/merge to main after founder approval.
- Codex: codex/frontend owns client/ and assets.
- Claude: claude/backend owns server/, shared/, infra/; explicitly coordinate changes to root package/lockfile and shared docs. No concurrent ownership of same files.
- Keep each PR small; describe tests, risks, dependencies and acceptance criteria. Rebase/merge latest main regularly without destroying work. No force push.
- Cross-review each PR; manual approval if branch protection or cloud CI is unavailable on free private repo. Do not enable billed CI.
- Use docs/DECISIONS.md and a handoff note for schema decisions, issues, latest commit, next tasks. If cloud agent cannot persist changes, pause and ask founder for GitHub connection.
- Never give secrets to either agent in chat; configure securely. Do not publish repo or submit until founder approves and competition source access is confirmed.
