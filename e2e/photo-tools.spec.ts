import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { layoutProblems, open, watch } from './helpers'

interface Entry {
  id: string
  subject: string
  file: string
}
const pack = JSON.parse(readFileSync('public/starter/credits.json', 'utf8')) as Entry[]
const first = (subject: string) => `starter:${pack.find((p) => p.subject === subject)?.id ?? 'missing'}`
const choose = (page: Page, text: RegExp) => page.locator('.seg label').filter({ hasText: text }).first().click()

test('Loomis finds the head, or says it is unsure', async ({ page }) => {
  const errors = watch(page)
  await open(page, `loomis?photo=${first('portraits')}`)
  await expect(page.getByText(/Placed by the app|This fit is a guess/)).toBeVisible({ timeout: 60_000 })
  await page.getByLabel(/^Step 10:/).click()
  expect(await layoutProblems(page)).toEqual([])
  expect(errors).toEqual([])
})

test('Gesture draws the figure line by line', async ({ page }) => {
  const errors = watch(page)
  await open(page, `gesture?photo=${first('gesture')}`)
  await page.getByLabel(/^Step 9:/).click({ timeout: 60_000 })
  expect(await layoutProblems(page)).toEqual([])
  expect(errors).toEqual([])
})

test('Color names a spot and gives a recipe from the box', async ({ page }) => {
  const errors = watch(page)
  await open(page, `color?photo=${first('portraits')}`)
  await expect(page.locator('.named .name')).not.toBeEmpty()
  await expect(page.locator('.recipe')).toContainText(/Pan \d+ .+\(row \d, \d+\w\w from left\)/)
  for (const mode of [/Find a color/, /Color map/, /Values/]) {
    await choose(page, mode)
    await page.waitForTimeout(400)
    expect(await layoutProblems(page)).toEqual([])
  }
  expect(errors).toEqual([])
})

test('Pen plans zones, directions, drawing and time', async ({ page }) => {
  const errors = watch(page)
  await open(page, `pen?photo=${first('architecture')}`)
  await expect(page.locator('.zonelist li')).toHaveCount(4, { timeout: 60_000 })
  await choose(page, /^Direction$/)
  expect(await layoutProblems(page)).toEqual([])
  await choose(page, /^Drawing$/)
  await choose(page, /^Line and wash$/)
  await expect(page.getByText('isn’t waterproof')).toBeVisible()
  await choose(page, /^2$/)
  await expect(page.locator('.timeline li')).toHaveCount(4)
  await expect(page.getByText(/^Skip:/)).toBeVisible()
  expect(await layoutProblems(page)).toEqual([])
  expect(errors).toEqual([])
})

test('a practice session runs, pauses and ends in a contact sheet', async ({ page }) => {
  const errors = watch(page)
  await open(page, 'practice')
  await page.getByRole('button', { name: /^Start/ }).click()
  await expect(page.locator('.pose .frame img')).toBeVisible()
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Flip' }).click()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: /Resume|Go on|Continue/ }).first()).toBeVisible()
  await page.keyboard.press('Space')
  await page.mouse.move(200, 300)
  await page.locator('.pose').click({ position: { x: 150, y: 250 } })
  await page.getByRole('button', { name: /^(End|Stop|Finish)/ }).first().click()
  await expect(page.locator('.photos.large li').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('an upload keeps the way up its camera noted', async ({ page }) => {
  // Stored lying on its side, with the note "turn me a quarter clockwise": 400 wide and 600 high once turned.
  const file = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#808080' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer()
  await open(page, 'photos')
  await page.setInputFiles('input[type=file]', { name: 'phone.jpg', mimeType: 'image/jpeg', buffer: file })
  const img = page.locator('.photos img[src^="blob:"], .photos img[src^="data:"]').first()
  await expect(img).toBeVisible()
  const [w, h] = await img.evaluate(async (i: HTMLImageElement) => {
    await i.decode()
    return [i.naturalWidth, i.naturalHeight]
  })
  expect((w ?? 0) / (h ?? 1)).toBeCloseTo(2 / 3, 1)
})

test('a wrong guess on a profile can be restarted as a side view', async ({ page }) => {
  await open(page, 'loomis?photo=starter:portraits-11')
  await page.getByRole('button', { name: 'Adjust it' }).click({ timeout: 60_000 })
  await page.getByRole('button', { name: 'Profile, facing left' }).click()
  await expect(page.getByText('In profile, facing your left.')).toBeVisible()
  await page.getByRole('button', { name: 'Undo my changes' }).click()
  await expect(page.getByText('This fit is a guess.')).toBeVisible()
})
