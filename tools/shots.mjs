// Screenshots of the running app into .shots/, for looking at.
//   npm run shots -- all            every screen at the three widths
//   npm run shots -- skull pen      only those
//   npm run shots -- pen --gray     in grayscale, to check that nothing relies on color
// It starts the dev server itself when none is running.
import { spawn } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const args = process.argv.slice(2)
const gray = args.includes('--gray')
const names = args.filter((a) => !a.startsWith('--'))
const url = 'http://localhost:5173/'
const sizes = { phone: [390, 844], tablet: [820, 1180], laptop: [1440, 900] }

const pack = JSON.parse(readFileSync('public/starter/credits.json', 'utf8'))
const of = (subject, n = 3) => pack.filter((p) => p.subject === subject).slice(0, n).map((p) => `starter:${p.id}`)

const step = (n) => async (page) => {
  const dot = page.getByLabel(new RegExp(`^Step ${n}:`))
  await dot.waitFor({ timeout: 60_000 })
  await dot.click()
  await page.waitForTimeout(1800)
}
const press = (text) => async (page) => {
  await page.locator('.seg label, button, a.btn').filter({ hasText: new RegExp(`^${text}$`) }).first().click({ timeout: 60_000 })
  await page.waitForTimeout(1800)
}
/** name → [route, ...things to do before the picture] */
const views = {
  practice: { home: ['practice'] },
  skull: { front: ['skull'], side: ['skull', press('Profile')], planes: ['skull', press('Planes')] },
  loomis: { lesson: ['loomis', step(9)], ...Object.fromEntries(of('portraits').map((p, i) => [`photo${i + 1}`, [`loomis?photo=${p}`, step(10)]])) },
  gesture: Object.fromEntries(of('gesture').map((p, i) => [`figure${i + 1}`, [`gesture?photo=${p}`, step(9)]])),
  color: {
    recipe: [`color?photo=${of('portraits')[0]}`],
    map: [`color?photo=${of('architecture')[0]}`, press('Color map')],
    find: [`color?photo=${of('architecture')[0]}`, press('Find a color')],
    box: ['color?view=box'],
    calibrate: ['color?view=calibrate'],
  },
  forms: { sphere: ['forms'] },
  pen: {
    zones: [`pen?photo=${of('architecture')[0]}`],
    arrows: [`pen?photo=${of('architecture')[0]}`, press('Direction')],
    drawing: [`pen?photo=${of('portraits')[0]}`, press('Drawing'), step(5)],
    basics: ['pen?view=basics'],
  },
  photos: { all: ['photos'] },
  settings: { all: ['settings'] },
}

const wanted = names.length === 0 || names.includes('all') ? Object.keys(views) : names
for (const n of wanted) if (!views[n]) throw new Error(`No view "${n}". Choose from: ${Object.keys(views).join(', ')}`)

const up = () => fetch(url).then((r) => r.ok, () => false)
let server = null
if (!(await up())) {
  server = spawn('npx', ['vite', '--port', '5173', '--strictPort'], { stdio: 'ignore' })
  for (let i = 0; i < 50 && !(await up()); i++) await new Promise((r) => setTimeout(r, 200))
}
mkdirSync('.shots', { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let failed = false
await Promise.all(
  Object.entries(sizes).map(async ([size, [width, height]]) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: size !== 'laptop' })
    for (const name of wanted)
      for (const [view, [route, ...acts]] of Object.entries(views[name])) {
        const page = await context.newPage()
        const file = `.shots/${name}-${view}-${size}${gray ? '-gray' : ''}.png`
        try {
          await page.goto(`${url}#/${route}`)
          if (gray) await page.addStyleTag({ content: 'html { filter: grayscale(1) }' })
          await page.waitForTimeout(name === 'skull' ? 2500 : 1200)
          for (const act of acts) await act(page)
          await page.screenshot({ path: file })
          console.log(file)
        } catch (e) {
          failed = true
          console.error(`${file}: ${e.message.split('\n')[0]}`)
        }
        await page.close()
      }
  }),
)
await browser.close()
server?.kill()
process.exit(failed ? 1 : 0)
