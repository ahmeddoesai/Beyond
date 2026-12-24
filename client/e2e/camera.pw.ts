import { expect, test, type Page } from '@playwright/test'

test.beforeEach(({ launchOptions }) => {
  // Never grant these tests camera access without Chromium's simulated device.
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
})

const passthrough = (page: Page) => page.locator('video.passthrough')
const tracks = (page: Page) => passthrough(page).evaluate(el =>
  ((el as HTMLVideoElement).srcObject as MediaStream | null)?.getTracks().map(t => [t.kind, t.readyState]) ?? [])

test('launching turns on the camera and hand tracking, and nothing leaves the device', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const unexpected: string[] = []
  const requests: string[] = []
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin) {
      unexpected.push(request.method() + ' ' + url.origin + url.pathname)
      return route.abort()
    }
    requests.push(url.pathname)
    return route.continue()
  })
  page.on('websocket', socket => unexpected.push(socket.url()))
  await context.grantPermissions(['camera'], { origin })
  await page.goto('/#workspace')
  await expect(page.getByRole('button', { name: 'Turn off camera and hands' })).toBeVisible()
  await expect(passthrough(page)).toBeVisible()
  await expect.poll(() => tracks(page)).toEqual([['video', 'live']])
  await expect.poll(() => requests.includes('/tracking/hand_landmarker.task'), { timeout: 15000 }).toBe(true)
  expect(requests.some(path => path.endsWith('.wasm'))).toBe(true)
  await expect(page.getByRole('status', { name: 'Raise a hand to the camera' })).toBeVisible({ timeout: 20000 })
  expect(unexpected).toEqual([])
})

test('the camera switch stops the video track and is remembered', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  await page.goto('/#workspace')
  await expect.poll(() => tracks(page)).toEqual([['video', 'live']])
  // Keep the original stream so detaching it from the video can't pass for stopping the device.
  const stream = await passthrough(page).evaluateHandle(el => (el as HTMLVideoElement).srcObject as MediaStream)
  await page.getByRole('button', { name: 'Turn off camera and hands' }).click()
  await expect.poll(() => stream.evaluate(s => s.getTracks().map(t => t.readyState))).toEqual(['ended'])
  await expect(passthrough(page)).toBeHidden()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Turn on camera and hands' })).toBeVisible()
  expect(await tracks(page)).toEqual([])
})

test('a denied camera leaves the workspace usable with mouse and keyboard', async ({ page, context, baseURL }) => {
  await context.grantPermissions([], { origin: new URL(baseURL!).origin })
  await page.goto('/#workspace')
  await expect(page.getByText(/Allow the camera in the address bar/)).toBeVisible()
  expect(await tracks(page)).toEqual([])
  await page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Notes', exact: true }).click()
  const note = page.getByRole('textbox', { name: 'Note body' })
  await note.fill('Works without a camera')
  await expect(note).toHaveValue('Works without a camera')
})

test('leaving the workspace stops capture', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  await page.goto('/#workspace')
  await expect.poll(() => tracks(page)).toEqual([['video', 'live']])
  const stream = await passthrough(page).evaluateHandle(el => (el as HTMLVideoElement).srcObject as MediaStream)
  await page.getByRole('link', { name: 'Back to start' }).click()
  await expect.poll(() => stream.evaluate(s => s.getTracks().map(t => t.readyState))).toEqual(['ended'])
})

test('Start camera blocks the mic even with voice activation saved and Space pressed in chat', async ({ page, context, baseURL }) => {
  await context.grantPermissions(['camera'], { origin: new URL(baseURL!).origin })
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = constraints => {
      if (constraints?.audio) {
        document.documentElement.dataset.audioRequested = 'true'
        return Promise.reject(new Error('Microphone requested'))
      }
      return get(constraints)
    }
  })
  await page.route('**/api/**', route => route.abort())
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('beyond.guest.preferences.v1', JSON.stringify({
    camera: false, voice: true, immersion: 1, skeleton: false, twoHands: false,
  })))
  await page.reload()
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page).toHaveURL(/#camera$/)
  await expect.poll(() => tracks(page)).toEqual([['video', 'live']])
  await expect(page.locator('.hand-bones')).toBeVisible()
  await expect(page.locator('.scenery, .voice')).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Beyond AI' }).click()
  await expect(page.locator('.bai')).toBeVisible()
  await expect(page.locator('.bai-mic')).toHaveCount(0)
  await page.locator('.bai').press('Space')
  await page.getByRole('button', { name: 'Silent commands' }).click()
  await page.getByRole('button', { name: 'Start training' }).click()
  await expect(page.locator('[data-mouth-state="lost"]')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('html')).not.toHaveAttribute('data-audio-requested', 'true')
  await page.getByRole('button', { name: 'Turn off camera and hands' }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Turn on camera and hands' })).toBeVisible()
  await expect(page.locator('.voice, .bai-mic')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('beyond.guest.preferences.v1')!)))
    .toMatchObject({ camera: false, voice: true, immersion: 1, skeleton: false, twoHands: false })
})
