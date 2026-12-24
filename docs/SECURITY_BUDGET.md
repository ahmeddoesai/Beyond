# Privacy, permissions and usage limits

[Architecture](ARCHITECTURE.md) · [API contracts](CONTRACTS.md) · [Test plan](TESTING.md)

## What leaves the browser

| Feature | Data flow |
| --- | --- |
| Hand tracking, Lens detection and silent shortcuts | The browser processes video frames on the device. Camera permissions are optional. Decline the prompt or use the camera control to stop video. |
| Lens and image questions | Images go through the Worker to the same AI services as conversations. Selecting an object sends a crop. **Send scene to AI** sends a wider still. An assistant snapshot goes with its question. Check the background for private details before sharing. |
| Manual microphone | Hold to talk and release to send, or tap to start and tap again to dictate into the editor. Clips go to the transcription service. The manual recorder stops after 30 seconds. Escape cancels. |
| Voice Activation | Off by default. While it is on and the workspace is visible, the microphone stays open and the wake word is detected on the device; that audio is kept in memory for a few seconds and discarded. After “Beyond”, the clip (up to a second before the name, then up to 30 seconds) goes to the transcription service and its text to Beyond AI. A word mistaken for “Beyond” can send that sentence too. Nothing is stored. It stops when the setting is off, the workspace is left or the tab is hidden. Escape cancels. |
| AI conversation | Questions, relevant conversation turns and optional workspace context go to the same-origin Worker, which sends them to Adaption, or to Cloudflare Workers AI when Adaption refuses the request. The tab stores recent messages in session storage. Image thumbnails are kept in memory. |
| Guest apps | Notes, events, reminders, drawings, Studio projects, layout and settings use browser storage. Clearing site data can erase them. There is no account sync. |
| Community | Shared creations, nicknames and scores can be public. D1 stores community records. Use a nickname and leave personal details out of shared content. |

The [headers](../client/public/_headers) restrict scripts and connections to the app origin and block framing. The [tracking notice](../client/public/tracking/NOTICE.txt) describes the underlying vision library. The server uses a [signed guest cookie](../server/src/session.ts) and network-derived identifiers for abuse limits. These controls do not make a guest session an authenticated user account.

## Model output and permissions

The [AI pipeline](../server/src/ai.ts) validates model output, and the [client agent](../client/src/ai/agent.ts) checks permissions again. Creating a note, saving an artifact, creating an event or reminder, and closing a window require confirmation. Other actions can run immediately, including starting a timer. Viewers interpret bounded data with local code. They cannot launch programs on the host.

## How credits work

The judging build sets the [Worker configuration](../server/wrangler.jsonc) to `unlimited` for guest, network and global buckets, so there is no daily credit cap. Usage is still recorded. Before the judging build, the caps were 80 credits per guest, 200 per network and 900 globally per day. To restore them, set those numbers in `wrangler.jsonc`. A [ledger reservation](../server/src/ledger.ts) checks all three buckets together. Duplicate reservation IDs are rejected. The AI pipeline settles a known cost, keeps the estimate for unknown usage, or releases a request that failed before billable work.

**These are application limits, not an account billing guarantee.** The [provider](../server/src/workersai.ts) converts Workers AI usage to credits in units of ten neurons; [Adaption](../server/src/adaption.ts) usage is converted from token prices at $0.0005 a credit, so 900 credits is about $0.45 of prepaid balance. Final usage can exceed the estimate. [Community moderation](../server/src/community/) has separate limits and can consume inference outside this ledger. Other applications may share an account allocation.

An authenticated operator can pause AI through KV. The router also checks the flag before accepting new creations or scores that require moderation. Existing guest tools remain available. KV changes can take time to propagate.

## Working safely

Keep local values in the ignored `server/.dev.vars` file and deployment secrets in the platform’s secret store. Use test data for diagnostics. Never include tokens, cookies, chat history, identifiable webcam frames or microphone clips in public bug reports. Use the [test suite](TESTING.md) for quota and pause scenarios instead of changing production controls.
