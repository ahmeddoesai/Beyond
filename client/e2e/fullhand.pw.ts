import { expect, test, type Page } from '@playwright/test'

type Pose = { x: number; y: number; side: 'Left' | 'Right'; pinched?: boolean }
test.use({ viewport: { width: 1280, height: 800 } })

// Supply only the model output. Keep the real video loop, projection, pinch
// filtering, hit testing, canvas drawing and app controls in the test.
test.beforeEach(async ({ page, launchOptions }) => {
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  await page.addInitScript(() => {
    let poses: Pose[] = []
    let frames = 0
    window.addEventListener('test-poses', event => {
      poses = (event as CustomEvent<Pose[]>).detail
      frames = 0
    })

    function hand({ x, y, side, pinched }: Pose, width: number, height: number) {
      // Invert a mirrored, centered object-fit: cover webcam. The fingers
      // point down so the wrist stays in view when reaching the dock.
      const scale = Math.max(innerWidth / width, innerHeight / height)
      const direction = side === 'Left' ? -1 : 1
      const offsets = [
        [36, -182],
        [-12, -145], [-40, -116], [-56, -86], pinched ? [-5, -5] : [-66, -62],
        [0, -85], [0, -49], [0, -22], [0, 0],
        [30, -79], [31, -45], [33, -17], [34, 5],
        [61, -85], [64, -52], [66, -31], [67, -12],
        [86, -96], [94, -70], [99, -54], [103, -38],
      ]
      const points = offsets.map(([dx, dy]) => ({
        x: 0.5 - (x + direction * dx - innerWidth / 2) / (width * scale),
        y: 0.5 + (y + dy - innerHeight / 2) / (height * scale),
        z: 0,
      }))
      return { side, points }
    }

    class Hands extends EventTarget {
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
        const hands = poses.map(pose => hand(pose, frame.width, frame.height))
        frame.close()
        this.reply({ type: 'sample', time, hands })
        if (++frames === 8) window.dispatchEvent(new Event('test-poses-applied'))
      }
      terminate() { this.stopped = true }
    }
    window.Worker = new Proxy(window.Worker, {
      construct(Target, args) {
        if (String(args[0]).includes('hand.worker')) return new Hands()
        return Reflect.construct(Target, args)
      },
    })
  })
  await page.goto('/#workspace')
  await page.context().grantPermissions(['camera'], { origin: new URL(page.url()).origin })
  await page.getByRole('button', { name: 'Camera off', exact: true }).click()
  await page.getByRole('button', { name: 'Turn on camera', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Stop camera', exact: true })).toBeVisible()
  await expect(page.locator('canvas.hand-overlay')).toBeAttached()
})

async function show(page: Page, ...poses: Pose[]) {
  // Wait for captured frames rather than guessing a duration for the pinch.
  await page.evaluate(poses => new Promise<void>(resolve => {
    window.addEventListener('test-poses-applied', () => resolve(), { once: true })
    window.dispatchEvent(new CustomEvent('test-poses', { detail: poses }))
  }), poses)
}

test('both tracked hands render, clear on loss and disappear when capture stops', async ({ page }) => {
  const canvas = page.locator('canvas.hand-overlay')
  const painted = () => canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext('2d')!
    const half = Math.floor(el.width / 2)
    return [0, half].map(x => {
      const rgba = ctx.getImageData(x, 0, half, el.height).data
      for (let i = 3; i < rgba.length; i += 4) if (rgba[i] > 0) return true
      return false
    })
  })
  const left: Pose = { x: 300, y: 400, side: 'Left' }
  const right: Pose = { x: 900, y: 400, side: 'Right' }
  await show(page, left, right)
  await expect(page.locator('[data-hand-count="2"]')).toBeAttached()
  await expect.poll(painted).toEqual([true, true])
  await show(page, right)
  await expect.poll(painted).toEqual([false, true])
  await show(page)
  await expect.poll(painted).toEqual([false, false])
  await show(page, left, right)
  await expect.poll(painted).toEqual([true, true])
  await page.getByRole('button', { name: 'Stop camera', exact: true }).click()
  await expect(canvas).toHaveCount(0)
})

test('a tracked pinch selects Notes while losing a pinch cancels it', async ({ page }) => {
  const notes = page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Notes' })
  const point = await notes.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return { x: x + width / 2, y: y + height / 2 }
  })
  const open: Pose = { ...point, side: 'Right' }
  const closed = { ...open, pinched: true }
  const note = page.getByRole('textbox', { name: 'Note body' })
  await show(page, open)
  await show(page, closed)
  await show(page)
  await show(page, open)
  await expect(note).toHaveCount(0)
  await show(page, closed)
  await show(page, open)
  await expect(note).toBeVisible()
})
