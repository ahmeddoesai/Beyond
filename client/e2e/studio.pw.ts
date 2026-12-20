import { test, expect, type Page } from '@playwright/test'
const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true})

test.beforeEach(async ({page}) => {
  await page.goto('/#workspace')
  await button(page,'Studio').click()
})

test('navigate a diagram, explicitly save, restore after reload and export', async ({page}) => {
  await button(page,'Diagram').click()
  await page.getByLabel('Title',{exact:true}).fill('Morning')
  await page.getByLabel('Steps, one per line').fill('Wake up\nBreakfast\nWalk')
  await button(page,'Preview').click()
  await button(page,'Breakfast').click()
  await expect(page.locator('.flowboard strong')).toHaveText('Breakfast')
  await button(page,'Save').click()
  await expect(button(page,'Saved')).toBeVisible()
  await page.reload()
  await page.getByRole('button',{name:/Morning/}).click()
  await expect(page.locator('.flowboard strong')).toHaveText('Wake up')
  const download = page.waitForEvent('download')
  await button(page,'Export').click()
  expect((await download).suggestedFilename()).toMatch(/\.json$/)
  await button(page,'Library').click()
  await button(page,'Delete project').click()
  await button(page,'Delete').click()
  await expect(page.getByText('Morning')).toHaveCount(0)
})

test('create a mini-app and calculate again after closing and reopening it', async ({page}) => {
  await button(page,'Mini-app').click()
  await page.getByLabel('Title',{exact:true}).fill('Area')
  const formula = page.getByLabel('Formula using x and y')
  await formula.fill('x + bogus()')
  await button(page,'Preview').click()
  await expect(page.getByRole('alert')).toBeVisible()
  await formula.fill('x*y')
  await button(page,'Preview').click()
  await expect(page.locator('output')).toHaveText('50')
  await page.getByRole('slider',{ name:'x', exact:true }).press('ArrowRight')
  await expect(page.locator('output')).toHaveText('55')
  await button(page,'Save').click()
  await button(page,'Close').click()
  await button(page,'Studio').click()
  await page.getByRole('button',{name:/Area/}).click()
  await page.getByRole('slider',{ name:'y',exact:true }).press('ArrowRight')
  await expect(page.locator('output')).toHaveText('60')
})

test('a malformed file cannot inject markup or replace a project', async ({page}) => {
  await page.locator('.studio input[type=file]').setInputFiles({
    name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"kind":"diagram","html":"<img src=x>"}'),
  })
  await expect(page.getByRole('alert')).toContainText('valid Beyond diagram')
  await expect(page.locator('.studio img')).toHaveCount(0)
  await expect(page.locator('.library-row')).toHaveCount(0)
})
