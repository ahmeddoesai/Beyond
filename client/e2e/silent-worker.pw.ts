import { expect, test } from '@playwright/test'

test('silent training runs locally without audio and ends with the camera', async ({
  launchOptions, baseURL, page, context,
}) => {
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  const origin = new URL(baseURL!).origin
  const model = '/tracking/face_landmarker.task'
  const unexpected: string[] = []
  const local: string[] = []
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin !== origin || request.method() !== 'GET') {
      unexpected.push(request.method() + ' ' + url.origin + url.pathname)
      return route.abort()
    }
    local.push(url.pathname)
    return route.continue()
  })
  page.on('websocket', socket => unexpected.push(socket.url()))
  const faceWorkers = () => page.workers().filter(worker => worker.url().includes('face.worker'))
  const button = (name: string) => page.getByRole('button', { name, exact: true })

  await context.grantPermissions(['camera'], { origin })
  await page.goto('/#workspace')
  await button('Camera off').click()
  await button('Turn on camera').click()
  await expect(button('Stop camera')).toBeVisible()
  const video = page.locator('video.webcam')
  const stream = await video.evaluateHandle(el => (el as HTMLVideoElement).srcObject as MediaStream)
  const tracks = () => stream.evaluate(s => s.getTracks().map(t => [t.kind, t.readyState]))
  expect(await tracks()).toEqual([['video', 'live']])

  await button('Silent commands').click()
  await expect(button('Start training')).toBeVisible()
  expect(faceWorkers()).toHaveLength(0)
  expect(local).not.toContain(model)
  const [response] = await Promise.all([
    page.waitForResponse(response => new URL(response.url()).pathname === model),
    button('Start training').click(),
  ])
  expect(response.ok()).toBe(true)
  // Chrome's synthetic camera pattern contains no face. Run the actual model
  // and verify that the UI reports lost tracking instead of a command.
  await expect(page.locator('[data-mouth-state="lost"]')).toBeVisible({ timeout: 15000 })
  expect(faceWorkers()).toHaveLength(1)
  expect(await tracks()).toEqual([['video', 'live']])
  expect(local).toContain(model)

  await button('Stop camera').click()
  await expect.poll(tracks).toEqual([['video', 'ended']])
  await expect(video).toHaveJSProperty('srcObject', null)
  await expect(page.locator('[data-mouth-state]')).toHaveCount(0)
  await expect.poll(() => faceWorkers().length).toBe(0)
  expect(unexpected).toEqual([])
})
