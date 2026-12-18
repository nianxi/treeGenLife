import { readFileSync } from 'node:fs'

const h = readFileSync('dist/index.html', 'utf8')
console.log('sizeMB', (Buffer.byteLength(h) / 1e6).toFixed(2))
console.log('hasExternalScript', /<script[^>]+src=/.test(h))
console.log('hasAssetsHref', /href=["'][^"']*assets/.test(h))
console.log('hasInlineModule', /<script type=["']module["']>/.test(h))
console.log('hasGoogleFonts', /fonts\.google/.test(h))
console.log('hasTitle', h.includes('领养种子'))
