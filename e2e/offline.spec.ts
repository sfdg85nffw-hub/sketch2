import { expect, test } from '@playwright/test'
import { INNER, open, SCREENS, watch } from './helpers'

test('works without a connection once saved', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'laptop', 'once is enough')
  await open(page, 'settings')
  await expect(page.getByText('Everything is saved')).toBeVisible({ timeout: 60_000 })
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  const errors = watch(page)
  for (const path of [...SCREENS.map((s) => s[0]), ...INNER]) {
    await open(page, path)
    await page.waitForTimeout(400)
  }
  expect(errors).toEqual([])
  // The largest pieces, which are saved last.
  const sizes = await page.evaluate(async () => {
    const files = ['models/face_landmarker.task', 'models/pose_landmarker.task', 'models/skull.glb']
    return Promise.all(files.map(async (f) => (await (await fetch(f)).blob()).size))
  })
  for (const s of sizes) expect(s).toBeGreaterThan(100_000)
})
