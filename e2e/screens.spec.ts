import { expect, test } from '@playwright/test'
import { INNER, layoutProblems, open, SCREENS, watch } from './helpers'

for (const [path] of SCREENS)
  test(`${path} opens cleanly`, async ({ page }) => {
    const errors = watch(page)
    await open(page, path)
    await page.waitForTimeout(path === 'skull' || path === 'forms' ? 1500 : 300)
    expect(await layoutProblems(page)).toEqual([])
    expect(errors).toEqual([])
  })

for (const path of INNER)
  test(`${path} opens cleanly`, async ({ page }) => {
    const errors = watch(page)
    await open(page, path)
    expect(await layoutProblems(page)).toEqual([])
    expect(errors).toEqual([])
  })

test('every screen can be reached from the navigation', async ({ page }, info) => {
  await open(page, 'practice')
  for (const [path, name] of SCREENS) {
    const nav = page.getByRole('navigation')
    const link = nav.getByRole('link', { name, exact: true })
    if (info.project.name === 'phone' && !(await link.isVisible())) {
      await nav.getByRole('button').click()
      await page.getByRole('dialog').getByRole('link', { name: new RegExp(`^${name}`) }).click()
    } else await link.click()
    await expect(page).toHaveURL(new RegExp(`#/${path}`))
  }
})
