import { expect, test } from '@playwright/test'

// The hosted model is mocked at the API boundary; these replies exist only in this test.
test('Beyond AI drives the workspace: opens apps, starts a timer, and asks before saving a note', async ({ page }) => {
  await page.route('**/api/v1/usage', route => route.fulfill({ json: {
    schemaVersion: 1, aiEnabled: true, allowance: 80, used: 4, remaining: 76, resetsAt: '2026-12-21T00:00:00.000Z',
  } }))
  let request: { context?: { timeZone?: string; openApps?: string[] } } = {}
  await page.route('**/api/v1/ai/chat', async route => {
    request = route.request().postDataJSON()
    const body = route.request().postDataJSON() as { requestId: string }
    await route.fulfill({ json: {
      requestId: body.requestId, schemaVersion: 1, engine: 'Workers AI',
      text: 'Opening Notes, starting a 10 minute tea timer, and drafting your note.',
      actions: [
        { id: 'a1', type: 'open_app', confirmationRequired: false, payload: { appId: 'calculator' } },
        { id: 'a2', type: 'set_timer', confirmationRequired: false, payload: { minutes: 10, label: 'Tea' } },
        { id: 'a3', type: 'create_note', confirmationRequired: false, payload: { title: 'Shopping', body: 'Milk, mint' } },
      ],
      usage: { creditsUsed: 3, creditsRemaining: 73 },
    } })
  })
  await page.goto('/#workspace')
  await page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Beyond AI', exact: true }).click()
  await page.getByRole('textbox', { name: 'Message Beyond AI' }).fill('Open the calculator, set a tea timer and note milk and mint')
  await page.getByRole('button', { name: 'Send', exact: true }).click()

  await expect(page.locator('[data-window-id="calculator"]')).toBeVisible()
  const timer = page.locator('[data-window-id="timer"]')
  await expect(timer).toBeVisible()
  await expect(timer.getByText('Tea')).toBeVisible()
  expect(request.context?.timeZone).toBeTruthy()

  // Saving a note changes stored data, so it waits for approval.
  await expect(page.locator('[data-window-id="notes"]')).toHaveCount(0)
  await page.getByRole('button', { name: /Approve/ }).click()
  const notes = page.locator('[data-window-id="notes"]')
  await expect(notes).toBeVisible()
  await expect(notes.getByRole('textbox', { name: 'Note title' })).toHaveValue('Shopping')
})

test('minimizing stops dictation and closing discards late microphone permission', async ({ page, context, launchOptions, baseURL }) => {
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  await context.grantPermissions(['microphone'], { origin: new URL(baseURL!).origin })
  const posts: string[] = []
  page.on('request', r => { if (r.method() === 'POST') posts.push(r.url()) })
  await page.goto('/#workspace')
  const ai = page.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'Beyond AI', exact: true })
  const app = page.locator('[data-window-id="assistant"]')
  const mic = app.locator('.bai-mic')
  const tracks = await page.evaluateHandle(() => {
    const tracks: MediaStreamTrack[] = []
    const request = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async constraints => {
      if (constraints?.audio && tracks.length) {
        await new Promise(resolve => window.addEventListener('grant-mic', resolve, { once: true }))
      }
      const stream = await request(constraints)
      tracks.push(...stream.getAudioTracks())
      return stream
    }
    return tracks
  })
  const states = () => tracks.evaluate(list => list.map(track => track.readyState))
  await ai.click()
  await mic.click()
  await expect.poll(states).toEqual(['live'])
  await app.getByRole('button', { name: 'Minimize' }).click()
  await expect.poll(states).toEqual(['ended'])

  await ai.click()
  await mic.click()
  await expect(mic).toHaveAttribute('data-state', 'starting')
  await app.getByRole('button', { name: 'Close', exact: true }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('grant-mic')))
  await expect.poll(states).toEqual(['ended', 'ended'])
  expect(posts).toEqual([])
})
