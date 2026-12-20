# Architecture
Proposed: React + TypeScript + Vite; original CSS/WebGL glass, Motion, MediaPipe hand/pose as needed, Three.js, Web Workers. WebGPU optional, WebGL and accessible 2D fallbacks. Start without Rust. Use Cloudflare Workers with static assets for hosting/API if verified suitable; use IndexedDB for guest data and optional Supabase auth/DB later. Follow current official docs; CLI/setup based on supported environment and existing config, no unnecessary upgrades.

Client components: landing/onboarding; shell/window manager; app registry; permission manager; local tracking worker; action dispatcher; AI orb/chat; model adapter for browser-local fallback; artifact renderer; arcade; settings/persistence; performance controller.
Server components: verified inference adapter; input/schema validation; account/session validation; quotas and credit ledger; audit metadata without content; abuse protection; admin kill switch; optional sync.
Shared: versioned schemas, action and artifact types, errors, contract fixtures (clearly test-only).

Network: camera -> local tracking; snapshot only by deliberate consent -> server AI if permitted. Browser-local model where feasible; model downloads disclosed; verify licenses and compatibility. No app access to host OS, hidden background collection, unrestricted network or generated JS. Keep guest UI functional when inference is unavailable. If cloud provider blocked, test local text/vision models honestly; reduce supported hardware claims as necessary. No secret in the client.

Domains (planned, not changed): ahm3d.app landing, app.ahm3d.app workspace, dev.ahm3d.app private staging, admin.ahm3d.app protected admin; Beyond is live at the bare ahmx.cc (custom domain of the beyond-api Worker, 2026-12-20); its subdomains are other projects. Prefer same-origin API; inspect existing DNS/routes before changes. Cloudflare free limits, account eligibility, model access and any billing controls must be verified before deployment.
