import { generateMaps, grow, rules } from 'threejs-tree-gen'
import { packGeometry, packMaps } from './meshPack.js'

self.onmessage = (event) => {
  const { id, recipe } = event.data || {}
  try {
    const spec = rules(recipe)
    const grown = grow(spec)
    const wood = packGeometry(grown.wood)
    const foliage = packGeometry(grown.foliage)
    const bark = packMaps(generateMaps(spec, 'bark'))
    const leaf = packMaps(generateMaps(spec, 'leaf'))
    const packed = {
      wood: wood.packed,
      foliage: foliage.packed,
      leaves: grown.leaves,
      bark: bark.packed,
      leaf: leaf.packed,
    }
    const transfers = [
      ...wood.transfers,
      ...foliage.transfers,
      ...bark.transfers,
      ...leaf.transfers,
    ]
    self.postMessage({ id, ok: true, packed }, transfers)
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) })
  }
}
