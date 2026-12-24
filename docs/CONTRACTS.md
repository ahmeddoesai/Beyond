# API v1

[Architecture](ARCHITECTURE.md) · [Request schemas](../shared/src/api.ts) · [Community schemas](../shared/src/community.ts) · [Router](../server/src/index.ts)

The browser and Worker use the same TypeScript and Zod contracts. All paths below are relative to `/api/v1`. AI requests include `schemaVersion: 1`, a locale and a unique request ID of 8–64 letters, digits, underscores or hyphens. Generate a new ID for each new operation. Reusing a reservation ID is rejected.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Check that the Worker can answer. Does not call a model. |
| GET | `/usage` | Read the guest allowance, remaining credits, reset time and AI availability flag. |
| POST | `/ai/chat` | Up to 30 messages of 4,000 characters each, a mode and optional workspace context. |
| POST | `/ai/create` | Request a diagram, chart, scene, simulation or mini-app with a description and optional text context. |
| POST | `/ai/vision` | Ask about one JPEG, PNG or WebP still. The schema bounds each dimension to 16–2,048 pixels and the encoded payload to the base64 budget for 2 MiB. |
| POST | `/ai/transcribe` | Transcribe one audio clip in WebM, Ogg, MP4, WAV or MPEG. Returns text, which may be empty for silence. |
| GET | `/community/feed`, `/community/leaderboard` | Browse shared creations or scores by game. |
| POST | `/community/creations`, `/community/scores` | Share a creation or a score under a nickname, subject to moderation and limits. |
| POST | `/community/creations/{id}/like`, `/community/creations/{id}/report` | Like or report a shared creation. |
| GET / PUT | `/workspace` | Reserved for future sync. Currently returns `auth_required`. |
| POST | `/admin/disable-ai` | Authenticated operator control for the KV pause flag. |

## Example creation request

This is an illustrative request body for `POST /ai/create`. The [client](../client/src/ai/api.ts) usually fills in the envelope.

```json
{
  "schemaVersion": 1,
  "requestId": "example-orbit-001",
  "locale": "en",
  "kind": "simulation",
  "description": "A circular orbit around a star, centralMass 10000, radius 50, speed 14.14."
}
```

## What the browser accepts

The [response schema](../shared/src/api.ts) permits text, an engine name, optional usage, up to ten [actions](../shared/src/actions.ts) and up to three [artifacts](../shared/src/artifacts.ts). A display action must refer to an artifact in the same reply. Only supported actions are dispatched. A sensitive action always requires confirmation, even when the model omits that requirement.

- **Context.** Open app IDs, focused app, window IDs and time zone can accompany chat and vision. The client also selects recent conversation turns.
- **Time.** Reminders use local wall-clock time. Calendar events use local date and time. Relative requests use the supplied time zone when available.
- **3D.** The viewer uses a Y-up coordinate system. Positions are centers, rotations are XYZ radians and scale controls dimensions. A unit sphere has diameter one. A torus lies in the XZ plane.
- **Mini-apps.** A bounded [formula language](../shared/src/formula.ts) handles calculations. Toggles contribute 0 or 1.

The client maps [error codes](../shared/src/errors.ts) to localized messages. A timeout, quota denial or invalid response must remain visible as an error. [Server tests](../server/test/) and [client transport tests](../client/src/ai/api.test.ts) cover these boundaries.
