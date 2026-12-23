import { expect, test } from '@playwright/test'
import { layoutProblems, open, watch } from './helpers'

test('with no photos at all, practice says so and offers a way on', async ({ page }) => {
  const errors = watch(page)
  await page.route('**/starter/credits.json', (r) => r.fulfill({ json: [] }))
  await open(page, 'practice')
  await expect(page.getByText(/There are no .*photos to practice from yet/)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Start/ })).toHaveCount(0)
  expect(await layoutProblems(page)).toEqual([])
  await page.getByRole('link', { name: 'Add photos' }).click()
  await expect(page.getByRole('heading', { name: 'My photos' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Starter pack' })).toHaveCount(0)
  expect(errors).toEqual([])
})
