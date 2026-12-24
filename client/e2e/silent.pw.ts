import { expect, test } from '@playwright/test'

type MouthShape = [opening: number, width: number]

// Synthetic normalized mouth shapes. The rest of the pipeline (including
// capture, segmentation, training and command dispatch) runs in the app.
const notes: MouthShape[] = [
  [.06, .43], [.1, .37], [.16, .34], [.14, .35], [.08, .4],
  [.01, .49], [.06, .49], [.105, .52], [.07, .52], [.02, .49],
  [.008, .49], [.01, .49], [.07, .46], [.14, .39], [.18, .34],
  [.15, .35], [.09, .41], [.045, .47],
]
const other: MouthShape[] = [
  [.09, .53], [.17, .56], [.21, .59], [.17, .57], [.14, .57],
  [.08, .56], [.1, .55], [.13, .54], [.17, .56], [.18, .58], [.08, .53],
]

test('silent shortcuts require three examples, reject other motions, open Notes and forget training', async ({
  page, launchOptions, baseURL,
}) => {
  test.setTimeout(45_000)
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  await page.addInitScript(() => {
    // Log every cue the page shows. Cues like "unknown" last under a second, so polling the DOM on a
    // busy CI runner could miss them.
    const cues: string[] = []
    Object.assign(window, { cues })
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[data-mouth-state]')) {
        const value = el.getAttribute('data-mouth-state')
        if (value && cues.at(-1) !== value) cues.push(value)
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-mouth-state'] })
    const rest: MouthShape = [.008, .49]
    let shapes: MouthShape[] = []
    let start: number | undefined
    window.addEventListener('test-mouth', event => {
      shapes = (event as CustomEvent<MouthShape[]>).detail
      start = undefined
    })

    class Face extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null
      stopped = false
      constructor() {
        super()
        queueMicrotask(() => this.reply({ type: 'ready' }))
      }
      reply(data: object) {
        if (this.stopped) return
        const event = new MessageEvent('message', { data })
        this.onmessage?.(event)
        this.dispatchEvent(event)
      }
      postMessage({ frame, time }: { frame: ImageBitmap; time: number }) {
        frame.close()
        // Sample the trajectory at real video timestamps, independent of FPS.
        start ??= time
        const step = (time - start) / 65
        const i = Math.floor(step)
        const a = shapes[i] ?? rest
        const b = shapes[i + 1] ?? rest
        const [open, width] = a.map((value, k) => value + (b[k] - value) * (step - i))
        const features = [open, width, open / width, open * .79, open * .82,
          .061 + open * .2, .084 + open * .8, .01 + open * .3]
        const lips = Array.from({ length: 20 }, (_, n) => {
          const angle = n * Math.PI / 10
          return { x: .5 + .1 * width * Math.cos(angle), y: .58 + (.01 + .08 * open) * Math.sin(angle) }
        })
        this.reply({ type: 'sample', time, sample: { features, lips } })
      }
      terminate() { this.stopped = true }
    }

    // The real hand model competes with this test for CPU; on busy CI runners that stretched frame gaps
    // past the 250 ms limit and the simulated phrases were discarded. Hands are not under test here.
    class Hands extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null
      stopped = false
      constructor() {
        super()
        queueMicrotask(() => this.reply({ type: 'ready', gpu: false }))
      }
      reply(data: object) {
        if (this.stopped) return
        const event = new MessageEvent('message', { data })
        this.onmessage?.(event)
        this.dispatchEvent(event)
      }
      postMessage(data: { frame?: ImageBitmap; time?: number }) {
        if (!data.frame) return
        const { width, height } = data.frame
        data.frame.close()
        this.reply({ type: 'hands', time: data.time, width, height, hands: [] })
      }
      terminate() { this.stopped = true }
    }

    window.Worker = new Proxy(window.Worker, {
      construct(Target, args) {
        if (String(args[0]).includes('face.worker')) return new Face()
        if (String(args[0]).includes('hand.worker')) return new Hands()
        return Reflect.construct(Target, args)
      },
    })
  })
  await page.context().grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  await page.goto('/#camera')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const cue = (name: string) => page.locator(`[data-mouth-state="${name}"]`)
  const note = page.getByRole('textbox', { name: 'Note body' })
  const storage = () => page.evaluate(async () => ({
    // Opening Notes legitimately updates the window layout.
    local: Object.entries(localStorage).filter(([key]) => key !== 'beyond.guest.windows.v1'),
    session: Object.entries(sessionStorage),
    databases: await indexedDB.databases(),
  }))
  const saw = (name: string) => expect.poll(() => page.evaluate(n => (window as unknown as { cues: string[] }).cues.includes(n), name)).toBe(true)
  async function mouth(shapes: MouthShape[]) {
    await expect(cue('ready')).toBeVisible()
    await page.evaluate(() => { (window as unknown as { cues: string[] }).cues.length = 0 })
    await page.evaluate(detail => window.dispatchEvent(new CustomEvent('test-mouth', { detail })), shapes)
  }

  // The camera starts with the workspace; the shortcut button appears once it is live.
  await expect(button('Turn off camera and hands')).toBeVisible({ timeout: 15000 })
  await button('Silent commands').click()
  const before = await storage()
  const phrase = page.getByRole('group', { name: 'Phrase' })
  await expect(phrase.getByRole('button', { name: 'Open Notes' })).toHaveAttribute('aria-pressed','true')
  await button('Start training').click()
  for (let count = 1; count <= 3; count++) {
    await mouth(notes)
    if (count < 3) await expect(page.locator('.repeats .done')).toHaveCount(count)
    else await saw('learned')
    await expect(note).toHaveCount(0)
  }
  await expect(page.locator('.lip-contour polygon')).toHaveAttribute('points', /[0-9]+\.[0-9]+,/)
  expect(await storage()).toEqual(before)

  await button('Manage shortcuts').click()
  await button('Retrain').click()
  await mouth(notes)
  await expect(cue('moving')).toBeVisible()
  await button('Cancel training').click()
  await expect(cue('ready')).toBeVisible()
  await expect(note).toHaveCount(0)

  await mouth(other)
  await saw('unknown')
  await expect(note).toHaveCount(0)
  await mouth(notes)
  await saw('matched')
  await expect(note).toBeVisible()

  const win = page.locator('[data-window-id="notes"]')
  await win.getByRole('button',{name:'Maximize'}).click()
  const close = win.getByRole('button',{name:'Close', exact:true})
  await close.click({ trial: true })
  await page.setViewportSize({ width:375, height:667 })
  await expect(page.locator('.silent-status')).toBeInViewport()
  await close.click()
  await expect(note).toHaveCount(0)
  await button('Stop and forget shortcuts').click()
  await expect(page.locator('.lip-contour, [data-mouth-state]')).toHaveCount(0)
  await button('Silent commands').click()
  await expect(button('Start training')).toBeVisible()
  await expect(button('Forget all')).toHaveCount(0)
  await expect(button('Retrain')).toHaveCount(0)
  expect(await storage()).toEqual(before)
  await button('Close setup').click()
  await button('Turn off camera and hands').click()
  await expect(button('Silent commands')).toHaveCount(0)
})
