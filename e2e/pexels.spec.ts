import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { open } from './helpers'

/** Pexels itself is stood in for here: there is no key to test against. The shapes follow its documentation. */
async function pretend(page: Page, status = 200) {
  const jpg = await sharp({ create: { width: 900, height: 1350, channels: 3, background: '#a08060' } }).jpeg().toBuffer()
  const asked: string[] = []
  await page.route('https://api.pexels.com/**', async (r) => {
    asked.push(r.request().url())
    expect(await r.request().headerValue('authorization')).toBe('test-key')
    await r.fulfill({
      status,
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: status !== 200 ? {} : {
        page: 1, per_page: 40, total_results: 400,
        photos: Array.from({ length: 40 }, (_, i) => ({
          id: 1000 + i, width: 4000, height: 6000, url: `https://www.pexels.com/photo/${1000 + i}/`, photographer: `Photographer ${i}`, photographer_url: 'https://www.pexels.com/@x', alt: 'A dancer',
          src: Object.fromEntries(['original', 'large2x', 'large', 'medium'].map((s) => [s, `https://images.pexels.com/photos/${1000 + i}/p.jpeg`])),
        })),
      },
    })
  })
  await page.route('https://images.pexels.com/**', (r) => r.fulfill({ body: jpg, contentType: 'image/jpeg', headers: { 'access-control-allow-origin': '*' } }))
  return asked
}
const key = async (page: Page) => {
  await open(page, 'settings')
  await page.getByLabel(/Pexels key/).fill('test-key')
  await page.getByRole('button', { name: 'Save and check' }).click()
}

test('a session on Pexels photos credits the photographer', async ({ page }) => {
  const asked = await pretend(page)
  await key(page)
  await expect(page.getByText('The key works')).toBeVisible()
  await page.getByText('Use the starter pack').click()
  await open(page, 'practice')
  await page.getByRole('button', { name: /^Start/ }).click()
  await expect(page.locator('.pose .frame img')).toBeVisible()
  const credit = page.locator('.credit')
  await expect(credit).toContainText(/Photographer \d+/)
  await expect(credit.getByRole('link', { name: /Pexels/ })).toHaveAttribute('href', /pexels\.com\/photo/)
  expect(asked.length).toBeGreaterThan(1)
  // Poses of under two seconds are not kept.
  await page.waitForTimeout(3000)
  await page.keyboard.press('Escape')
  // The same photo in Color: its pixels can be read, so it was loaded in a way that allows it.
  await page.getByRole('link', { name: 'Open photo 1 in Color' }).click()
  await expect(page.locator('.named .name')).toHaveText(/brown|tan|beige/i)
})

for (const [status, text] of [[401, 'did not accept your key'], [429, 'hourly limit']] as const)
  test(`says what is wrong on a ${status} answer`, async ({ page }) => {
    await pretend(page, status)
    await key(page)
    await expect(page.getByText(text)).toBeVisible()
  })
