import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import type { Plugin } from 'vite'

/** After a build, lists every file in it and writes the service worker that keeps them for offline use. */
export function offline(): Plugin {
  let out = 'dist'
  return {
    name: 'offline',
    apply: 'build',
    configResolved(c) {
      out = join(c.root, c.build.outDir)
    },
    closeBundle() {
      const files: Record<string, [string, number]> = {}
      const walk = (dir: string) => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const at = join(dir, e.name)
          if (e.isDirectory()) walk(at)
          else if (e.name !== 'sw.js') {
            const data = readFileSync(at)
            files[relative(out, at).split(sep).join('/')] = [createHash('sha256').update(data).digest('hex').slice(0, 10), data.length]
          }
        }
      }
      walk(out)
      writeFileSync(join(out, 'sw.js'), readFileSync(new URL('./sw.js', import.meta.url), 'utf8').replace('__FILES__', JSON.stringify(files)))
    },
  }
}
