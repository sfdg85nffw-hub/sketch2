// Makes public/models/skull.glb (all skull bones, one mesh each) and
// public/models/skull-planes.glb (the same skull reduced to flat facets).
// The source is downloaded once, checked against its SHA-256, and cached outside the repo.
//   node tools/extract-skull.mjs [path/to/ecorche.glb]
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, dedup } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

const URL_ = 'https://raw.githubusercontent.com/Charleeh/ecorche/320805e06aee51e2e6f6b22533eb2a59d43f2d4d/model/ecorche.glb'
const SHA = '9744d3dffced835961104447d23a781ad469588289ce322d84d000e0d498326c'
const KEEP = /^(Frontal bone|Occipital bone|Sphenoid bone|Ethmoid|Vomer|Mandible|(Left|Right) (parietal bone|temporal bone|zygomatic bone|maxilla|nasal bone|lacrimal bone|palatine bone|inferior nasal concha)|.* tooth)$/

const cache = process.argv[2] ?? 'node_modules/.cache/ecorche.glb'
if (!existsSync(cache)) {
  await mkdir('node_modules/.cache', { recursive: true })
  const res = await fetch(URL_)
  if (!res.ok) throw new Error(`Download failed: ${res.status}`)
  await writeFile(cache, Buffer.from(await res.arrayBuffer()))
}
const bytes = await readFile(cache)
const sha = createHash('sha256').update(bytes).digest('hex')
if (sha !== SHA) throw new Error(`Checksum mismatch: ${sha}`)

await MeshoptDecoder.ready
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})
const doc = await io.readBinary(new Uint8Array(bytes))
console.log('extensions', doc.getRoot().listExtensionsUsed().map((e) => e.extensionName))
for (const node of doc.getRoot().listNodes()) {
  const name = node.getExtras().name ?? node.getName()
  if (!node.getMesh()) continue
  if (KEEP.test(name)) node.setName(name)
  else node.dispose()
}
await doc.transform(prune(), dedup())

let tris = 0
let meshes = 0
const names = []
for (const node of doc.getRoot().listNodes()) {
  if (!node.getMesh()) continue
  meshes++
  names.push(node.getName())
  for (const p of node.getMesh().listPrimitives()) tris += p.getIndices().getCount() / 3
}
await writeFile('public/models/skull.glb', await io.writeBinary(doc))
console.log({ meshes, tris, bytes: (await readFile('public/models/skull.glb')).length })
console.log(names.join(', '))
