import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.beforeEach(({ launchOptions }) => {
  // Never grant these tests camera access without Chromium's simulated device.
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
})

async function enable(page: Page) {
  await page.goto('/#workspace')
  await page.context().grantPermissions(['camera'], { origin: new URL(page.url()).origin })
  const video = page.locator('video.webcam')
  await button(page, 'Camera off').click()
  await expect(page.getByRole('dialog', { name: 'Private camera' })).toBeVisible()
  await expect(video).toHaveJSProperty('srcObject', null)
  await button(page, 'Turn on camera').click()
  await expect(button(page, 'Stop camera')).toBeVisible()
  await expect(video).toBeVisible()

  // Keep the original stream handle so detaching it from the video can't
  // masquerade as actually stopping the device.
  const stream = await video.evaluateHandle(el => (el as HTMLVideoElement).srcObject as MediaStream)
  const tracks = () => stream.evaluate(s => s.getTracks().map(t => [t.kind, t.readyState]))
  expect(await tracks()).toEqual([['video', 'live']])
  return tracks
}

test('declining consent or denying browser permission leaves the workspace usable', async ({ page }) => {
  await page.goto('/#workspace')
  await page.context().grantPermissions([], { origin: new URL(page.url()).origin })
  await button(page, 'Camera off').click()
  await button(page, 'Keep it off').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('video.webcam')).toHaveJSProperty('srcObject', null)

  await button(page, 'Camera off').click()
  await button(page, 'Turn on camera').click()
  await expect(page.getByText(/Camera access denied/)).toBeVisible()
  await expect(button(page, 'Camera off')).toBeVisible()
  await expect(button(page, 'Enable gestures')).toHaveCount(0)
  await expect(page.locator('video.webcam')).toHaveJSProperty('srcObject', null)
  await button(page, 'Notes').click()
  const note = page.getByRole('textbox', { name: 'Note body' })
  await note.fill('Camera-free workspace')
  await expect(note).toHaveValue('Camera-free workspace')
})

test('stopping the camera ends its video track and removes the preview', async ({ page }) => {
  const tracks = await enable(page)
  await button(page, 'Stop camera').click()
  await expect.poll(tracks).toEqual([['video', 'ended']])
  await expect(page.locator('video.webcam')).toBeHidden()
  await expect(page.locator('video.webcam')).toHaveJSProperty('srcObject', null)
  await expect(button(page, 'Enable gestures')).toHaveCount(0)
})

test('leaving the workspace stops capture and re-entry requires fresh consent', async ({ page }) => {
  const tracks = await enable(page)
  await page.getByRole('link', { name: 'Back to home' }).click()
  await expect.poll(tracks).toEqual([['video', 'ended']])
  await page.goBack()
  await expect(button(page, 'Camera off')).toBeVisible()
  await expect(page.locator('video.webcam')).toHaveJSProperty('srcObject', null)
})

test('gesture tracking starts with the camera, stays local and shuts down with the camera', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL!).origin
  const requests: string[] = []
  const unexpected: string[] = []
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.origin + url.pathname)
      return route.abort()
    }
    requests.push(url.pathname)
    return route.continue()
  })
  page.on('websocket', socket => unexpected.push(socket.url()))
  const tracks = await enable(page)
  const model = '/tracking/hand_landmarker.task'
  await expect(button(page, 'Stop hand tracking')).toBeVisible()
  await expect(page.getByText('Show an open hand')).toBeVisible({ timeout: 15000 })
  expect(requests).toContain(model)
  expect(requests).not.toContain('/tracking/face_landmarker.task')
  expect(requests.some(path => path.endsWith('.wasm'))).toBe(true)
  const frames = () => page.locator('video.webcam').evaluate(el =>
    (el as HTMLVideoElement).getVideoPlaybackQuality().totalVideoFrames)
  await expect.poll(frames).toBeGreaterThan((await frames()) + 8)
  await button(page, 'Pause gestures').click()
  await expect(button(page, 'Resume gestures')).toBeVisible()
  expect(await tracks()).toEqual([['video', 'live']])
  await button(page, 'Resume gestures').click()
  await expect(page.getByText('Show an open hand')).toBeVisible({ timeout: 15000 })
  await button(page, 'Stop camera').click()
  await expect.poll(tracks).toEqual([['video', 'ended']])
  await expect(button(page, 'Stop gestures')).toHaveCount(0)
  expect(unexpected).toEqual([])
})
