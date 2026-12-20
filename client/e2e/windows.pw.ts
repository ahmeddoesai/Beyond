import { expect, test, type Locator, type Page } from '@playwright/test'

test.use({ viewport: { width: 1280, height: 840 }, reducedMotion: 'reduce' })

async function open(page: Page, name: 'Notes' | 'Calculator' | 'Timer') {
  const dock = page.getByRole('navigation', { name: 'Dock' })
  await dock.getByRole('button', { name, exact: true }).click()
  const frame = page.locator(`[data-window-id="${name.toLowerCase()}"]`)
  await expect(frame).toBeVisible()
  return frame
}

async function bounds(element: Locator) {
  const box = await element.boundingBox()
  if (!box) throw new Error('Expected a visible window or handle')
  return box
}

async function drag(page: Page, handle: Locator, dx: number, dy: number) {
  const { x, y, width, height } = await bounds(handle)
  const startX = Math.round(x + width / 2)
  const startY = Math.round(y + height / 2)
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(startX + dx, startY + dy, { steps: 6 })
  await page.mouse.up()
}

test('mouse and keyboard changes survive maximize, restore and reload', async ({ page }) => {
  await page.goto('/#workspace')
  const notes = await open(page, 'Notes')
  const handle = notes.locator('[data-drag-handle]')
  const initial = await bounds(notes)
  await drag(page, handle, -64, -40)
  await expect.poll(() => notes.boundingBox()).toMatchObject({ x: initial.x - 64, y: initial.y - 40 })
  await drag(page, notes.locator('[data-resize="se"]'), 80, 32)
  await expect.poll(() => notes.boundingBox()).toMatchObject({ width: initial.width + 80, height: initial.height + 32 })
  await handle.press('ArrowRight')
  await handle.press('Shift+ArrowDown')
  const changed = { x: initial.x - 48, y: initial.y - 40, width: initial.width + 80, height: initial.height + 48 }
  await expect.poll(() => notes.boundingBox()).toEqual(changed)

  await notes.getByRole('button', { name: 'Maximize' }).click()
  await expect.poll(() => notes.boundingBox()).toEqual(await bounds(page.locator('.bw-layer')))
  await page.reload()
  await expect(notes.getByRole('button', { name: 'Restore' })).toBeVisible()
  await handle.press('Enter')
  await expect.poll(() => notes.boundingBox()).toEqual(changed)

  await page.setViewportSize({ width: 375, height: 667 })
  await expect.poll(async () => {
    const frame = await bounds(notes)
    const layer = await bounds(page.locator('.bw-layer'))
    return frame.x >= layer.x && frame.y >= layer.y &&
      frame.x + frame.width <= layer.x + layer.width + 1 &&
      frame.y + frame.height <= layer.y + layer.height + 1
  }).toBe(true)
  await page.setViewportSize({ width: 1280, height: 840 })
  await expect.poll(() => notes.boundingBox()).toEqual(changed)
})

test('clicking an overlapping window raises it and minimizing reveals the previous window', async ({ page }) => {
  await page.goto('/#workspace')
  const notes = await open(page, 'Notes')
  const calculator = await open(page, 'Calculator')
  // New windows fan out around the space; slide the calculator over the notes first.
  const n = await bounds(notes), c = await bounds(calculator)
  await drag(page, calculator.locator('[data-drag-handle]'),
    Math.round(n.x + n.width / 2 - (c.x + c.width / 2)), Math.round(n.y + n.height / 2 - (c.y + c.height / 2)))
  const topAtCenter = () => notes.evaluate(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return document.elementFromPoint(x + width / 2, y + height / 2)
      ?.closest<HTMLElement>('[data-window-id]')?.dataset.windowId
  })
  await expect.poll(topAtCenter).toBe('calculator')
  const title = notes.locator('[data-drag-handle]')
  await title.click({ position: { x: 42, y: 26 } })
  await expect(title).toBeFocused()
  await expect.poll(topAtCenter).toBe('notes')

  await notes.getByRole('button', { name: 'Minimize' }).click()
  await expect(notes).toBeHidden()
  await expect(calculator.locator('[data-drag-handle]')).toBeFocused()
  await open(page, 'Notes')
  await expect.poll(topAtCenter).toBe('notes')
  await notes.getByRole('button', { name: 'Close' }).click()
  await expect(notes).toHaveCount(0)
  await expect(calculator).toHaveAttribute('data-active', 'true')
})

test('notes save locally and deletion requires confirmation', async ({ page }) => {
  await page.goto('/#workspace')
  const notes = await open(page, 'Notes')
  const title = notes.getByRole('textbox', { name: 'Note title' })
  const body = notes.getByRole('textbox', { name: 'Note body' })
  await title.fill('Drawing practice')
  await title.press('Enter')
  await expect(body).toBeFocused()
  await page.keyboard.type('Sketch the horizon.')
  await notes.getByRole('button', { name: 'New note' }).click()
  await title.fill('Draft')
  await page.reload()
  await expect(title).toHaveValue('Draft')
  await notes.getByRole('button', { name: 'Delete note' }).click()
  await notes.getByRole('button', { name: 'Cancel' }).click()
  await expect(title).toHaveValue('Draft')
  await notes.getByRole('button', { name: 'Delete note' }).click()
  await notes.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(title).toHaveValue('Drawing practice')
  await expect(body).toHaveValue('Sketch the horizon.')
})

test('calculator accepts keyboard and pointer input and recovers from division by zero', async ({ page }) => {
  await page.goto('/#workspace')
  const calculator = await open(page, 'Calculator')
  const keypad = calculator.getByRole('group', { name: 'Calculator' }).filter({ has: page.locator('output') })
  await keypad.focus()
  await page.keyboard.type('7+3*4')
  await page.keyboard.press('Enter')
  const output = calculator.locator('output')
  await expect(output).toHaveText('19')
  for (const name of ['Divide', '0', 'Equals']) {
    await calculator.getByRole('button', { name, exact: true }).click()
  }
  await expect(output).toHaveText('Cannot divide by zero')
  await calculator.getByRole('button', { name: '8', exact: true }).click()
  await expect(output).toHaveText('8')
})

test('timer pauses, runs when minimized and resets to the custom duration', async ({ page }) => {
  await page.clock.install()
  await page.goto('/#workspace')
  const timer = await open(page, 'Timer')
  const clock = timer.getByRole('timer')
  await timer.getByRole('button', { name: 'Custom duration' }).click()
  await timer.getByLabel('Minutes').fill('1')
  await timer.getByLabel('Seconds').fill('15')
  await timer.getByRole('button', { name: 'Set timer' }).click()
  await expect(clock).toHaveText('01:15')
  await timer.getByRole('button', { name: 'Start' }).click()
  await page.clock.fastForward(10_000)
  await timer.getByRole('button', { name: 'Pause' }).click()
  const paused = await clock.innerText()
  expect(paused).not.toBe('01:15')
  await page.clock.fastForward(90_000)
  await expect(clock).toHaveText(paused)
  await timer.getByRole('button', { name: 'Resume' }).click()
  await timer.getByRole('button', { name: 'Minimize' }).click()
  await expect(timer).toBeHidden()
  await page.clock.fastForward(90_000)
  await open(page, 'Timer')
  await expect(clock).toHaveText('00:00')
  await expect(timer.getByRole('status')).toHaveText('Time’s up')
  await timer.getByRole('button', { name: 'Reset timer' }).click()
  await expect(clock).toHaveText('01:15')
})
