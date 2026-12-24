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

### Measured offline, 2026-12-24
975 clips the engine was not tuned on, played through the listener, settings and models of commit 45aca67 in Node. No microphone, room or browser noise suppression was involved. Another 196 clips from the same set helped find bugs during development and are left out. This was the second run on these clips: the first scored a listener that was then replaced, and its results were not used to change the engine. Later changes are not in these numbers: a drawn-out "Beyond" read as "A Beyond" (01d8bf5), "be on" before a question taken as the name, and a stricter second check of the hosted transcript.

Counts are clips. "Captured" means a finished question was ready to send.

| Clips starting with "Beyond" | Noise | Woke | Captured |
| --- | --- | --- | --- |
| Synthetic voices | none | 70/72 | 68/72 |
| Synthetic voices | room, 20 / 10 / 5 dB | 52/54, 35/36, 52/54 | 52/54, 33/36, 49/54 |
| Synthetic voices | people talking, 20 / 10 / 5 dB | 15/54, 6/36, 12/54 | 11/54, 0/36, 0/54 |
| Spliced human speech | none | 37/40 | 37/40 |
| Spliced human speech | room, 20 / 10 / 5 dB | 27/30, 19/20, 25/30 | 27/30, 18/20, 25/30 |
| Spliced human speech | people talking, 20 / 10 / 5 dB | 22/30, 11/20, 16/30 | 12/30, 0/20, 0/30 |

| Clips not spoken to Beyond | Noise | Would send a clip |
| --- | --- | --- |
| Synthetic sentences | none / 10 dB | 2/72, 1/108 |
| Recorded human reading, "beyond" mid-sentence | none | 5/70 |
| Recorded human reading, no "beyond" | none | 0/60 |
| Recorded human reading, cut to start at the ordinary word "beyond" | none / 10 dB | 14/35, 20/70 |

- Without added noise, a question was ready a median 0.85 s after synthetic speech ended (90% within 1.32 s). The on-device words had a 7.1% word error rate for synthetic and 6.5% for spliced questions, counting captured questions only. The hosted transcript that replaces them was not measured.
- Synthetic voices are Kokoro-82M. Human speech is LibriSpeech (CC BY 4.0). Spliced clips join a human "beyond", cut from the middle of a sentence, to another reader's question, so nobody is calling a name in them.
- A clip that would be sent is checked again against the hosted transcript before anything is asked. That check was measured only on synthetic macOS voices, assuming a perfect transcript: 0 of 165 ordinary sentences would have been asked, and all 90 questions said after a pause were.

To repeat it, feed 16 kHz mono clips to `Listener` in 512-sample frames, with the settings in `voice.worker.ts` and the models in `client/public/voice`. The clips and scripts are not in this repository.

### Other wake words
Settings lets people replace "Beyond". Measured offline on 2026-12-24 with synthetic macOS voices, no added noise, assuming a perfect hosted transcript. "About the word" means ordinary sentences that start with it or something like it, such as "Friday is my favourite day".

| Word | Questions asked | Other speech asked by mistake | About the word, asked by mistake |
| --- | --- | --- | --- |
| Friday | 32/32 | 0/120 | 8/16 |
| Jarvis | 29/32 | 0/120 | 13/16 |
| Computer | 28/32 | 0/120 | 12/16 |
| Nova | 26/32 | 0/120 | 6/16 |
| Hey Atlas | 19/32 | 0/120 | 5/16 |

"Hey" in front of the chosen word was understood in 15 of 15 clips each for Beyond, Jarvis and Computer.

### Known limits
- Only "Beyond" has grammar rules that tell a name from an ordinary sentence. A sentence that starts with another chosen word is often asked.
- "Beyond" is heard only after about 0.25 s of quiet, so it is missed straight after other speech.
- With people talking in the background it often misses the name, and does not notice that the question has ended.
- A sentence that starts with the ordinary word "beyond" can be taken as a question, as the last row shows.

### Needs a person with a microphone
Recognition of real voices, accents and distances; a laptop's own speakers and noise suppression; Bluetooth and unplugged microphones; the browser's permission prompt; battery use over a long session; Arabic; Safari and Firefox.
