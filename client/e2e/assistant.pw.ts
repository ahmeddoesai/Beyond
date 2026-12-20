import { test, expect } from '@playwright/test'

// Drive the browser API boundary deterministically. No production module includes these responses.
test('a test-only language model receives a snapshot only after Send, with separate project review and save', async ({ page, launchOptions }) => {
  expect(launchOptions.args).toContain('--use-fake-device-for-media-stream')
  const calls:string[] = []
  await page.exposeFunction('recordModelInput',(type:string) => { calls.push(type) })
  await page.addInitScript(() => {
    Object.defineProperty(globalThis,'LanguageModel',{ configurable:true, value: {
      availability: async () => 'available',
      create: async () => ({
        destroy: () => {},
        prompt: async (list: { content:{type:string; value:unknown}[] }[]) => {
          const inputs = list[0].content
          const record = (window as unknown as {recordModelInput:(type:string)=>Promise<void>}).recordModelInput
          for (const input of inputs) await record(input.value instanceof Blob ? 'image' : 'text')
          return JSON.stringify({ title:'Test flow', data:{
            layout:'flow', nodes:[{ id:'a',label:'First' },{ id:'b',label:'Second' }],edges:[{from:'a',to:'b'}],
          } })
        },
      }),
    } })
  })
  await page.goto('/#workspace')
  const btn = (name: string) => page.getByRole('button',{name,exact:true})
  await page.context().grantPermissions(['camera'],{origin:new URL(page.url()).origin})
  await btn('Camera off').click()
  await btn('Turn on camera').click()
  await expect(btn('Stop camera')).toBeVisible()
  await btn('Assistant').click()
  await btn('Take snapshot for preview').click()
  await expect(page.locator('.ba-file img')).toBeVisible()
  await btn('Remove image').click()
  await btn('Take snapshot for preview').click()
  await expect(page.locator('.ba-file img')).toBeVisible()
  await btn('Stop camera').click()
  await page.getByLabel('Reply format').selectOption('diagram')
  await page.getByLabel('Ask in English').fill('Show steps')
  expect(calls).toEqual([])
  await btn('Send').click()
  await btn('Review in Studio').click()
  expect(calls).toEqual(['text','image'])
  await page.getByRole('button',{name:/Open from assistant/}).click()
  await expect(page.locator('.flowboard strong')).toHaveText('First')
  expect(await page.evaluate(() => localStorage.getItem('beyond.projects.v1'))).toBeNull()
  await btn('Save').click()
  const raw = await page.evaluate(() => localStorage.getItem('beyond.projects.v1'))
  expect(raw).toContain('Test flow')
  expect(raw).not.toMatch(/snapshot|Show steps|blob:|data:image/)
  await expect(page.locator('.ba-file img')).toHaveCount(0)
})
