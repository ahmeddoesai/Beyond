# Verification

[Continuous integration](https://github.com/ahmeddoesai/Beyond/actions/workflows/ci.yml) · [Workflow source](../.github/workflows/ci.yml) · [Manual walkthrough](../JUDGES.md)

## Run the checks

From the repository root with Node 22, npm and Chrome installed, run the following. The browser tests serve the built app on port 4188. Rebuild after client changes.

```bash
npm ci
npm run check
npm run lint -w client
npm run build -w client
npm run test:browser -w client -- --trace off
(cd server && npx wrangler deploy --dry-run --outdir dist)
```

The last command bundles the Worker locally. The [browser configuration](../client/playwright.config.ts) uses Chrome with a simulated media device. The [AI browser tests](../client/e2e/ai.pw.ts) exercise controlled responses. Passing those checks does not establish physical tracking quality or provider availability.

## Evidence from 24 December 2026

| Check | Observation | Boundary |
| --- | --- | --- |
| Automated tests | The [dock revision](https://github.com/ahmeddoesai/Beyond/commit/22e69b9) passed 327 unit tests and 18 Chrome tests. | Counts describe this revision. Use Actions for the current branch. |
| Production workspace | Notes, Calendar, Timer, Reminders, Whiteboard and the four Arcade start screens were exercised. The dock stayed hidden after reload and could be restored from Settings. | A browser walkthrough does not establish support on all devices. |
| Production AI | Real requests returned a timer action, note approval, diagram, chart, 3D scene, simulation, mini-app and an answer about a still image. | This samples output and routing. Model responses vary. See [captures](GALLERY.md). |
| Speech | The hosted transcription endpoint returned text for a generated speech clip. | This did not measure room noise, accents or physical microphone accuracy. |
| Lens | The real on-device model identified a clock on a synthetic camera feed. | Object detection on a real desk will vary. |
| Input | Simulated landmarks exercised gestures. A physical webcam trial showed cursor jumps and missed pinches near the edge of the image. | Real two-hand reliability remains an open issue. Keep the mouse available. |
| Silent shortcuts | Model startup and matching were tested with simulated input. | False activations with a real face remain unmeasured. |
| Quotas and service failures | Automated tests cover duplicate reservations, denial and provider failures. | Production quotas were not exhausted and the production pause flag was not toggled. |

## Manual checks for the next build

1. Decline the camera prompt. Open Notes, move and resize it, enter sample text and reload. Confirm the text and layout survive.
2. Enable the camera. Test a pinch in the center and near each edge, then move one hand out of view mid-drag. Check for cursor jumps, stuck presses and accidental clicks.
3. Open Beyond AI. Tap the mic to dictate, cancel with Escape and test a delayed permission grant after closing the window. Confirm that cancelled audio is never submitted.
4. For a diagram or orbit request, distinguish a valid response from an error. Decline a proposed note and verify that Notes remains unchanged.
5. Switch to Arabic at a narrow viewport. Check the dock, Home and window controls in right-to-left layout. Repeat with reduced motion.

## Voice activation
Run `npm run build -w client`, then `npm run test:browser -w client -- voice.pw.ts`. Recorded clips go through `getUserMedia`, the audio thread, the voice worker and the real models in Chrome. The hosted AI is mocked. The clips are synthetic voices ([origin and licence](../client/e2e/fixtures/voice/README.md)), so these tests show that the pipeline works, not how well it hears people.

### Needs a person with a microphone
Recognition of real voices, accents and distances; a laptop's own speakers and noise suppression; Bluetooth and unplugged microphones; the browser's permission prompt; battery use over a long session; Arabic; Safari and Firefox.
