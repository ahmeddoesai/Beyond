import { expect, test } from '@playwright/test'

test('both hands render and losing focus or tracking cancels a pinch', async ({ page, baseURL, launchOptions }) => {
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  await page.context().grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  await page.addInitScript(() => {
    localStorage.setItem('beyond.coach.v1', 'done')
    localStorage.setItem('beyond.guest.preferences.v1', JSON.stringify({ skeleton: false, twoHands: false }))
    // Supply only hand detections. Keep the real camera loop, projection, filtering and hit testing.
    class Hands {
      onmessage?: (event: MessageEvent) => void
      constructor() { queueMicrotask(() => this.onmessage?.(new MessageEvent('message', { data: { type: 'ready' } }))) }
      postMessage({ frame, time }: { frame: ImageBitmap; time: number }) {
        const { width, height } = frame
        frame.close()
        const mode = document.body.dataset.pose
        const box = document.querySelector('.dock [data-icon="notes"]')!.getBoundingClientRect()
        const gap = mode === 'pinch' ? 2 : 22
        const scale = Math.max(innerWidth / width, innerHeight / height)
        const hands = !mode ? [] : ['Right', 'Left'].map((label, i) => {
          const x = i ? innerWidth * .75 : innerWidth / 2 + (box.x + box.width / 2 - innerWidth / 2) * .84
          const y = i ? innerHeight / 2 : innerHeight / 2 + (box.y + box.height / 2 - innerHeight / 2) * .84
          const points = [[52, 130], [24, 96], [8, 74], [0, 42], [-gap, 0],
            [24, 65], [24, 40], [24, 20], [gap, 0], [48, 64], [48, 36], [48, 12], [48, -10],
            [72, 65], [72, 42], [72, 20], [72, 0], [96, 72], [96, 56], [96, 40], [96, 23]]
          return { label, score: 1, points: points.map(([dx, dy]) => [
            .5 - (x + dx - innerWidth / 2) / (scale * width), .5 + (y + dy - innerHeight / 2) / (scale * height),
          ]) }
        })
        this.onmessage?.(new MessageEvent('message', { data: { type: 'hands', hands, time, width, height } }))
      }
      terminate() {}
    }
    window.Worker = new Proxy(window.Worker, {
      construct: (Target, args) => String(args[0]).includes('hand.worker') ? new Hands() : Reflect.construct(Target, args),
    })
  })
  await page.goto('/#camera')
  const notes = page.locator('.dock [data-icon="notes"]')
  const body = page.getByRole('textbox', { name: 'Note body' })
  const pose = (value: string) => page.evaluate(v => { document.body.dataset.pose = v }, value)
  const painted = () => page.locator('.hand-bones').evaluate((canvas: HTMLCanvasElement) => {
    const box = document.querySelector('.dock [data-icon="notes"]')!.getBoundingClientRect()
    const ctx = canvas.getContext('2d')!
    const x = innerWidth / 2 + (box.x + box.width / 2 - innerWidth / 2) * .84
    const y = innerHeight / 2 + (box.y + box.height / 2 - innerHeight / 2) * .84
    return [[x,y], [innerWidth * .75, innerHeight / 2]].map(([x, y]) =>
      ctx.getImageData((x + 52) * canvas.width / innerWidth, (y + 130) * canvas.height / innerHeight, 1, 1).data[3] > 0)
  })
  await pose('open')
  await expect.poll(painted).toEqual([true, true])
  for (const loss of ['blur', 'missing']) {
    await pose('pinch')
    await expect(notes).toHaveAttribute('data-hand-press', '')
    await page.evaluate(kind => {
      document.body.dataset.pose = ''
      if (kind === 'blur') window.dispatchEvent(new Event('blur'))
    }, loss)
    await expect.poll(painted).toEqual([false, false])
    await expect(notes).not.toHaveAttribute('data-hand-press', '')
    await pose('open')
    await expect(notes).toHaveAttribute('data-hand-hover', '')
    await expect(body).toHaveCount(0)
  }
  await pose('pinch')
  await expect(notes).toHaveAttribute('data-hand-press', '')
  await pose('open')
  await expect(body).toBeVisible()
})
