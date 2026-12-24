import { expect, type Page } from '@playwright/test'

export const SCREENS = [
  ['practice', 'Practice'],
  ['skull', 'Skull'],
  ['loomis', 'Loomis'],
  ['gesture', 'Gesture'],
  ['color', 'Color'],
  ['forms', 'Forms'],
  ['pen', 'Pen'],
  ['photos', 'Photos'],
  ['settings', 'Settings'],
] as const
/** Pages one level down. */
export const INNER = ['color?view=box', 'color?view=calibrate', 'pen?view=basics', 'loomis/photo'] as const

/** Collects everything the browser complains about. Notes from the software graphics driver don't count. */
export function watch(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && !/GL Driver|GPU stall|swiftshader/i.test(m.text()))) errors.push(m.text())
  })
  return errors
}

export async function open(page: Page, path: string): Promise<void> {
  await page.goto(`./#/${path}`)
  await expect(page.getByLabel('Loading')).toHaveCount(0)
  await expect(page.locator('main h1, main h2, main button').first()).toBeVisible()
}

/** Nothing may stick out sideways, and nothing to tap may be tiny. */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth} wide`)
    for (const e of document.querySelectorAll<HTMLElement>('.page, .panel')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className} scrolls sideways by ${e.scrollWidth - e.clientWidth}`)
    for (const e of document.querySelectorAll<HTMLElement>('button, a.btn, select, summary, .nav a')) {
      const r = e.getBoundingClientRect()
      if (r.width && r.height && (r.height < 30 || r.width < 30)) out.push(`small target: ${e.textContent?.trim() || e.getAttribute('aria-label')} ${Math.round(r.width)}×${Math.round(r.height)}`)
      if (r.width && !(e.textContent?.trim() || e.getAttribute('aria-label') || e.querySelector('img[alt]:not([alt=""])'))) out.push(`no name: ${e.outerHTML.slice(0, 80)}`)
    }
    return out
  })
}
