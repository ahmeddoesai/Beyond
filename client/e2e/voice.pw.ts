import { expect, test, type Page, type Request } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Recorded speech runs through the real worklet, voice detector and models. Only the hosted AI is mocked, at
// the API boundary. These are synthetic voices: they prove the pipeline works, not how well it hears people.
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/voice/${name}.wav`, import.meta.url))
// Chrome's own fake microphone plays this file on a loop: one question every 12 seconds.
test.use({ actionTimeout: 15_000, launchOptions: { args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${fixture('looped-microphone')}`] } })
// Each test loads the speech models, which takes a while on a small CI machine.
test.describe.configure({ timeout: 120_000 })
const SLOW = { timeout: 45_000 }

declare global {
  interface Window { mic: { tracks: MediaStreamTrack[]; spoken: number; say: (name: string) => Promise<void>; unplug: () => void } }
}

const DIAGRAM = {
  version: 1, id: 'holes', title: 'Inside a black hole', kind: 'diagram',
  data: {
    layout: 'flow',
    nodes: [{ id: 'star', label: 'Dying star' }, { id: 'collapse', label: 'Core collapse' }, { id: 'horizon', label: 'Event horizon' }],
    edges: [{ from: 'star', to: 'collapse' }, { from: 'collapse', to: 'horizon' }],
  },
}
type Reply = { text: string; actions?: object[]; artifacts?: object[] }
type Failure = { status: number; code: string; retryable: boolean }
const fails = (route: Parameters<Parameters<Page['route']>[1]>[0], { status, code, retryable }: Failure) => {
  const { requestId } = route.request().postDataJSON() as { requestId: string }
  return route.fulfill({ status, json: { requestId, schemaVersion: 1, error: { code, message: code, retryable } } })
}

/** Mock the hosted AI and record what the page sends to it. */
async function hostedAi(page: Page) {
  const ai = {
    /** What the next transcription returns, and the answer that follows it. */
    hears: '', reply: { text: 'A plain answer.' } as Reply,
    transcribeFails: null as Failure | null, chatFails: null as Failure | null,
    /** Set to hold answers back until it resolves. */
    gate: null as Promise<void> | null,
    clips: [] as Buffer[], chats: [] as { messages: { role: string; content: string }[] }[], other: [] as string[],
  }
  page.on('request', (request: Request) => {
    const { pathname } = new URL(request.url())
    if (request.method() !== 'GET' && !/\/ai\/(transcribe|chat)$/.test(pathname)) ai.other.push(pathname)
  })
  await page.route('**/api/v1/usage', route => route.fulfill({ json: {
    schemaVersion: 1, aiEnabled: true, allowance: 80, used: 4, remaining: 76, resetsAt: '2030-01-01T00:00:00.000Z',
  } }))
  await page.route('**/api/v1/ai/transcribe', async route => {
    const body = route.request().postDataJSON() as { requestId: string; audio: { mimeType: string; dataBase64: string } }
    expect(body.audio.mimeType).toBe('audio/wav')
    ai.clips.push(Buffer.from(body.audio.dataBase64, 'base64'))
    if (ai.transcribeFails) return fails(route, ai.transcribeFails)
    await route.fulfill({ json: { requestId: body.requestId, schemaVersion: 1, engine: 'Workers AI', text: ai.hears } })
  })
  await page.route('**/api/v1/ai/chat', async route => {
    const body = route.request().postDataJSON() as { requestId: string; messages: { role: string; content: string }[] }
    ai.chats.push(body)
    const { reply, chatFails } = ai
    await ai.gate
    if (chatFails) return fails(route, chatFails)
    // The page may have cancelled while this was held back.
    await route.fulfill({ json: { requestId: body.requestId, schemaVersion: 1, engine: 'Workers AI', ...reply } }).catch(() => undefined)
  })
  return ai
}

/** Replace the microphone with one the test can talk into; the stream it returns is a real one. */
async function microphone(page: Page) {
  await page.route('**/fixture-audio/*', route => route.fulfill({ path: fixture(route.request().url().split('/').at(-1)!), contentType: 'audio/wav' }))
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    let context: AudioContext | undefined, out: MediaStreamAudioDestinationNode | undefined
    window.mic = {
      tracks: [], spoken: 0,
      async say(name) {
        const data = await (await fetch(`/fixture-audio/${name}`)).arrayBuffer()
        if (!context || !out) return
        await context.resume()
        const source = context.createBufferSource()
        source.buffer = await context.decodeAudioData(data)
        source.connect(out)
        // A breath first: "Beyond" is listened for at the start of an utterance, after a quarter second of quiet.
        source.start(context.currentTime + 0.5)
        await new Promise(resolve => { source.onended = resolve })
      },
      unplug() {
        const track = window.mic.tracks.at(-1)!
        track.stop()
        track.dispatchEvent(new Event('ended'))
      },
    }
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (!constraints?.audio) return original(constraints)
      context ??= new AudioContext()
      out = context.createMediaStreamDestination()
      window.mic.tracks.push(...out.stream.getTracks())
      return out.stream
    }
    const speak = speechSynthesis.speak.bind(speechSynthesis)
    speechSynthesis.speak = utterance => { window.mic.spoken++; speak(utterance) }
  })
}
const say = (page: Page, name: string) => page.evaluate(name => window.mic.say(name), name)
const tracks = (page: Page) => page.evaluate(() => window.mic.tracks.map(track => track.readyState))

/** Preferences as a returning visitor would have them. The camera is off unless a test needs it. */
const prefer = (page: Page, prefs: object = {}) => page.addInitScript(prefs => {
  localStorage.setItem('beyond.guest.preferences.v1', JSON.stringify({ camera: false, ...prefs }))
  localStorage.setItem('beyond.coach.v1', 'done')
}, prefs)

const app = (page: Page, id: string) => page.locator(`[data-window-id="${id}"]`)
const statusBar = (page: Page) => page.locator('.status-bar')
const log = (page: Page) => page.getByRole('log', { name: 'Conversation' })
const micOn = (page: Page) => page.getByRole('button', { name: 'Microphone on. Turn off Voice Activation' })
const voiceSwitch = (page: Page) => page.getByRole('switch', { name: 'Voice Activation' })

async function openSettings(page: Page) {
  await statusBar(page).getByRole('button', { name: 'Settings', exact: true }).click()
  await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Beyond AI' }).click()
}
/** Turn Voice Activation on the way a person does, then put Settings away. */
async function enable(page: Page) {
  await page.goto('/#workspace')
  await openSettings(page)
  await voiceSwitch(page).click()
  await app(page, 'settings').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(micOn(page)).toBeVisible(SLOW)
}

/** Loudness every 20 ms of a 16 kHz mono 16-bit WAV, compressed so a quiet word ending counts too. */
function envelope(wav: Buffer) {
  expect(wav.toString('ascii', 0, 4)).toBe('RIFF')
  expect(wav.readUInt16LE(22)).toBe(1)
  expect(wav.readUInt32LE(24)).toBe(16_000)
  const samples = wav.subarray(wav.indexOf('data') + 8), out: number[] = []
  for (let i = 0; i + 640 <= samples.length; i += 640) {
    let sum = 0
    for (let k = i; k < i + 640; k += 2) sum += samples.readInt16LE(k) ** 2
    out.push(Math.cbrt(Math.sqrt(sum / 320)))
  }
  return out
}
/** How completely a clip contains a fixture, 0..1. Losing 0.2 s at the start or 0.3 s at the end gives under 0.98. */
function contains(clip: Buffer, name: string) {
  const want = envelope(readFileSync(fixture(name))), have = envelope(clip)
  const pad = Array<number>(want.length).fill(0), all = [...pad, ...have, ...pad]
  const energy = (x: number[]) => Math.sqrt(x.reduce((sum, v) => sum + v * v, 0))
  let best = 0
  for (let at = 0; at + want.length <= all.length; at++) {
    const part = all.slice(at, at + want.length)
    best = Math.max(best, part.reduce((sum, v, i) => sum + v * want[i]!, 0) / (energy(part) * energy(want) || 1))
  }
  return best
}

test('voice activation is off until it is turned on, and asks for no microphone', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  const models: string[] = []
  page.on('request', request => { if (/\.onnx|ort-wasm/.test(request.url())) models.push(request.url()) })
  await page.goto('/#workspace')
  await openSettings(page)
  await expect(voiceSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await expect(micOn(page)).toHaveCount(0)
  expect(await tracks(page)).toEqual([])
  expect(models).toEqual([])
  expect([...ai.clips, ...ai.chats, ...ai.other]).toEqual([])
})

test('Chrome’s microphone: one spoken question opens Beyond AI with a written answer and its diagram', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['microphone'], { origin: new URL(baseURL!).origin })
  const ai = await hostedAi(page)
  ai.hears = 'Beyond, explain black holes.'
  ai.reply = { text: 'A black hole is a region where gravity lets nothing escape.', artifacts: [DIAGRAM] }
  await prefer(page)
  await enable(page)

  await expect(log(page).getByText('gravity lets nothing escape')).toBeVisible(SLOW)
  await expect(log(page).getByText('Explain black holes.')).toBeVisible()
  await expect(app(page, 'viewer').locator('text', { hasText: 'Event horizon' })).toBeVisible()
  // The loop is silent for nine seconds after each question, so a second request here would be a duplicate.
  expect(ai.clips).toHaveLength(1)
  expect(ai.chats).toHaveLength(1)
  expect(ai.chats[0]!.messages.at(-1)).toEqual({ role: 'user', content: 'Explain black holes.' })
  expect(ai.other).toEqual([])
})

test('consecutive questions keep their context, with the dock hidden, the camera off and no window open', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page, { showDock: false })
  await enable(page)
  await expect(page.getByRole('navigation', { name: 'Dock' })).toHaveCount(0)
  await expect(app(page, 'assistant')).toHaveCount(0)

  const questions = [
    ['black-holes', 'Explain black holes.', 'Gravity so strong that light cannot leave.'],
    ['falls-inside', 'What happens if something falls inside one?', 'Tides stretch it on the way in.'],
    ['no-pause', 'What is quantum computing?', 'Computing with quantum states.'],
    ['long-pause', 'Explain photosynthesis.', 'Plants turn light into sugar.'],
    ['slow-name', 'How do volcanoes erupt?', 'Pressure forces magma up.'],
    ['short-pause', 'How far away is the moon?', 'About 384,000 km.'],
  ] as const
  for (const [i, [name, question, answer]] of questions.entries()) {
    await expect(micOn(page)).toBeVisible(SLOW)
    ai.hears = `Beyond, ${question}`
    ai.reply = { text: answer }
    await say(page, name)
    await expect(log(page).getByText(answer)).toBeVisible(SLOW)
    expect(ai.clips).toHaveLength(i + 1)
    expect(contains(ai.clips[i]!, name), `${name} reached the server whole`).toBeGreaterThan(0.98)
    const asked = questions.slice(0, i + 1).flatMap(([, q, a]) => [q, a]).slice(0, -1)
    expect(ai.chats.map(chat => chat.messages.at(-1)!.content)).toHaveLength(i + 1)
    expect(ai.chats[i]!.messages.map(message => message.content)).toEqual(asked)
  }
})

test('what is said while the voice models are loading is never sent', async ({ page }) => {
  const ai = await hostedAi(page)
  let load = () => {}
  const loading = new Promise<void>(resolve => { load = resolve })
  await page.route('**/voice/words-encoder.ort', async route => { await loading; await route.continue() })
  await microphone(page)
  await prefer(page, { voice: true })
  await page.goto('/#workspace')
  await expect.poll(() => tracks(page), SLOW).toEqual(['live'])
  await say(page, 'black-holes')
  load()
  await expect(page.locator('.voice')).toHaveAttribute('data-mic', 'on', SLOW)
  // Long enough for a kept question to end and be sent.
  await page.waitForTimeout(3_000)
  expect(ai.clips).toHaveLength(0)
  ai.hears = 'Beyond, explain black holes.'
  await say(page, 'black-holes')
  await expect.poll(() => ai.chats.length, SLOW).toBe(1)
  expect(ai.clips).toHaveLength(1)
})

test('conversation that only mentions “beyond” is never sent', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await enable(page)
  await say(page, 'chatter')
  expect([...ai.clips, ...ai.chats, ...ai.other]).toEqual([])
  // A real question afterwards is the only thing that goes out, without the chatter before it.
  ai.hears = 'Beyond, explain black holes.'
  await say(page, 'black-holes')
  await expect(log(page).getByText('A plain answer.')).toBeVisible(SLOW)
  expect(ai.clips).toHaveLength(1)
  expect(ai.chats).toHaveLength(1)
  expect(envelope(ai.clips[0]!).length * 0.02).toBeLessThan(5)
})

test('answers stay silent and leave the draft and the attached picture alone, with hand tracking running', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page, { camera: true })
  await page.addInitScript(() => localStorage.setItem('beyond.ai.speak', 'on'))
  await enable(page)
  await expect(page.getByRole('button', { name: 'Turn off camera and hands' })).toBeVisible(SLOW)
  await page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Beyond AI', exact: true }).click()
  const draft = page.getByRole('textbox', { name: 'Message Beyond AI' })
  await draft.fill('Half a thought')
  await page.getByRole('button', { name: 'Show the camera view' }).click()
  const picture = page.getByRole('button', { name: 'Remove the camera snapshot' })
  await expect(picture).toBeVisible()
  await app(page, 'assistant').getByRole('button', { name: 'Minimize' }).click()

  ai.hears = 'Beyond, explain black holes.'
  await say(page, 'black-holes')
  await expect(log(page).getByText('A plain answer.')).toBeVisible(SLOW)
  await expect(app(page, 'assistant')).toBeVisible()
  await expect(draft).toHaveValue('Half a thought')
  await expect(picture).toBeVisible()
  expect(ai.chats).toHaveLength(1)
  expect(ai.other).toEqual([])
  expect(await page.evaluate(() => window.mic.spoken)).toBe(0)
})

test('while it thinks nothing else is asked, and Escape cancels', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await enable(page)
  let release = () => {}
  ai.gate = new Promise(resolve => { release = resolve })
  ai.hears = 'Beyond, explain black holes.'
  ai.reply = { text: 'Too late.' }
  await say(page, 'black-holes')
  await expect.poll(() => ai.chats.length, SLOW).toBe(1)
  await say(page, 'falls-inside')
  expect(ai.clips).toHaveLength(1)

  const cancelled = page.waitForEvent('requestfailed', request => request.url().endsWith('/ai/chat'))
  await page.keyboard.press('Escape')
  await cancelled
  release()
  ai.gate = null
  await expect(micOn(page)).toBeVisible(SLOW)
  ai.hears = 'Beyond, what happens if something falls inside one?'
  ai.reply = { text: 'Tides stretch it.' }
  await say(page, 'falls-inside')
  await expect(log(page).getByText('Tides stretch it.')).toBeVisible(SLOW)
  await expect(log(page).getByText('Too late.')).toHaveCount(0)
  expect(ai.chats).toHaveLength(2)
})

test('a blocked microphone is explained and can be retried', async ({ page, context, baseURL }) => {
  await context.grantPermissions([], { origin: new URL(baseURL!).origin })
  await hostedAi(page)
  await prefer(page)
  await page.goto('/#workspace')
  await openSettings(page)
  await voiceSwitch(page).click()
  await expect(page.getByRole('status').getByText(/Microphone blocked/)).toBeAttached(SLOW)
  await context.grantPermissions(['microphone'], { origin: new URL(baseURL!).origin })
  await statusBar(page).getByRole('button', { name: 'Try again' }).click()
  await expect(micOn(page)).toBeVisible(SLOW)
})

test('the wake word can be changed while listening, with one microphone open throughout', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await page.goto('/#workspace')
  await openSettings(page)
  await voiceSwitch(page).click()
  await expect(micOn(page)).toBeVisible(SLOW)
  const word = page.getByRole('textbox', { name: 'Wake word' }), save = page.getByRole('button', { name: 'Save', exact: true })
  await word.fill('okay')
  await expect(page.getByText('Too common.')).toBeVisible()
  await expect(save).toBeDisabled()
  await word.fill('jarvis')
  expect(await tracks(page)).toEqual(['live'])
  await save.click()
  await expect.poll(() => tracks(page), SLOW).toEqual(['ended', 'live'])
  await expect(statusBar(page).getByRole('status').getByText('Say “Jarvis” and your question')).toBeAttached(SLOW)
  await expect(micOn(page)).toBeVisible(SLOW)
  await say(page, 'black-holes')
  await page.waitForTimeout(2_000)
  expect(ai.clips).toEqual([])

  await page.getByRole('button', { name: 'Use Beyond' }).click()
  await expect.poll(() => tracks(page), SLOW).toEqual(['ended', 'ended', 'live'])
  await expect(micOn(page)).toBeVisible(SLOW)
  ai.hears = 'Beyond, explain black holes.'
  await say(page, 'black-holes')
  await expect(log(page).getByText('A plain answer.')).toBeVisible(SLOW)
  expect(ai.clips).toHaveLength(1)
})

test('listening survives a disconnected microphone and stops with the tab, the switch and the workspace', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await enable(page)
  await expect.poll(() => tracks(page)).toEqual(['live'])

  await page.evaluate(() => window.mic.unplug())
  await page.evaluate(() => navigator.mediaDevices.dispatchEvent(new Event('devicechange')))
  await expect.poll(() => tracks(page), SLOW).toEqual(['ended', 'live'])
  await expect(micOn(page)).toBeVisible(SLOW)
  ai.hears = 'Beyond, explain black holes.'
  await say(page, 'black-holes')
  await expect(log(page).getByText('A plain answer.')).toBeVisible(SLOW)

  const hide = (hidden: boolean) => page.evaluate(hidden => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  }, hidden)
  await hide(true)
  await expect.poll(() => tracks(page)).toEqual(['ended', 'ended'])
  await hide(false)
  await expect.poll(() => tracks(page), SLOW).toEqual(['ended', 'ended', 'live'])

  await micOn(page).click(SLOW)
  await expect.poll(() => tracks(page)).toEqual(['ended', 'ended', 'ended'])
  await expect.poll(() => page.workers().length).toBe(0)
  await openSettings(page)
  await expect(voiceSwitch(page)).toHaveAttribute('aria-checked', 'false')
  await voiceSwitch(page).click()
  await expect.poll(async () => (await tracks(page)).at(-1), SLOW).toBe('live')
  await page.getByRole('link', { name: 'Back to start' }).click()
  await expect.poll(async () => (await tracks(page)).at(-1)).toBe('ended')
  expect(ai.clips).toHaveLength(1)
})

test('failures are honest: on-device words stand in for transcription, and limits are explained', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await enable(page)
  ai.transcribeFails = { status: 503, code: 'provider_unavailable', retryable: true }
  await say(page, 'black-holes')
  await expect(log(page).getByText('A plain answer.')).toBeVisible(SLOW)
  expect(ai.chats[0]!.messages.at(-1)!.content).toMatch(/black hole/i)

  ai.transcribeFails = null
  ai.chatFails = { status: 503, code: 'provider_unavailable', retryable: true }
  ai.hears = 'Beyond, what happens if something falls inside one?'
  await expect(micOn(page)).toBeVisible(SLOW)
  await say(page, 'falls-inside')
  await expect(log(page).getByText('Beyond AI is busy right now.')).toBeVisible(SLOW)
  expect(ai.chats).toHaveLength(2)

  ai.transcribeFails = { status: 429, code: 'quota_exceeded', retryable: false }
  await expect(micOn(page)).toBeVisible(SLOW)
  await say(page, 'no-pause')
  await expect(statusBar(page).getByRole('status').getByText(/used all your AI credits/)).toBeAttached(SLOW)
  expect(ai.chats).toHaveLength(2)
})

test('a spoken request still needs approval before it changes saved data', async ({ page }) => {
  const ai = await hostedAi(page)
  await microphone(page)
  await prefer(page)
  await enable(page)
  ai.hears = 'Beyond, save a note to buy milk.'
  ai.reply = { text: 'I drafted the note.', actions: [{ id: 'a1', type: 'create_note', confirmationRequired: false, payload: { title: 'Shopping', body: 'Milk' } }] }
  await say(page, 'save-note')
  const approve = page.getByRole('button', { name: /Approve/ })
  await expect(approve).toBeVisible(SLOW)
  await expect(app(page, 'notes')).toHaveCount(0)
  await approve.click()
  await expect(app(page, 'notes').getByRole('textbox', { name: 'Note title' })).toHaveValue('Shopping')
})
