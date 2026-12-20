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
