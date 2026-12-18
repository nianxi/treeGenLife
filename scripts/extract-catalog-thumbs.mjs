import { writeFileSync, mkdirSync } from 'node:fs'
import { speciesCatalog } from 'threejs-tree-gen'

const treeIds = new Set(speciesCatalog.filter((s) => s.isTree).map((s) => String(s.id)))
console.log('tree ids', treeIds.size)

const res = await fetch('https://samg-coder.github.io/ProcThreeTree/')
if (!res.ok) throw new Error(`fetch studio failed: ${res.status}`)
const html = await res.text()
console.log('html bytes', html.length)

const vars = new Map()
for (const m of html.matchAll(/(\$[\w$]+|[A-Za-z_][\w$]*)=`(data:image\/webp;base64,[A-Za-z0-9+/=]+)`/g)) {
  vars.set(m[1], m[2])
}
console.log('thumb vars', vars.size)

const thumbs = {}
let hit = 0
let miss = 0
for (const m of html.matchAll(/"\.\/images\/(\d+)\.webp":(\$[\w$]+|[A-Za-z_][\w$]*)/g)) {
  const id = m[1]
  if (!treeIds.has(id)) continue
  const uri = vars.get(m[2])
  if (uri) {
    thumbs[id] = uri
    hit += 1
  } else {
    miss += 1
  }
}
console.log('hit', hit, 'miss', miss)

mkdirSync('src/life', { recursive: true })
const out = 'src/life/catalogThumbs.js'
const body =
  '/** Auto-generated TreeGen catalog thumbnails (data URIs). Do not edit. */\n' +
  `export const CATALOG_THUMBS = ${JSON.stringify(thumbs)}\n`
writeFileSync(out, body)
console.log('wrote', out, 'bytes', body.length)
