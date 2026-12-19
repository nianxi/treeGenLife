import * as THREE from 'three'

function copyArray(array) {
  return array.slice()
}

/** Pack a BufferGeometry into transferable typed arrays. */
export function packGeometry(geo) {
  const attrs = {}
  const transfers = []
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const array = copyArray(attr.array)
    attrs[name] = { array, itemSize: attr.itemSize, normalized: !!attr.normalized }
    transfers.push(array.buffer)
  }
  let index = null
  if (geo.index) {
    index = copyArray(geo.index.array)
    transfers.push(index.buffer)
  }
  const groups = (geo.groups || []).map((g) => ({
    start: g.start,
    count: g.count,
    materialIndex: g.materialIndex ?? 0,
  }))
  return { packed: { attrs, index, groups }, transfers }
}

export function unpackGeometry(packed) {
  const geo = new THREE.BufferGeometry()
  for (const [name, attr] of Object.entries(packed.attrs || {})) {
    geo.setAttribute(name, new THREE.BufferAttribute(attr.array, attr.itemSize, attr.normalized))
  }
  if (packed.index) geo.setIndex(new THREE.BufferAttribute(packed.index, 1))
  for (const g of packed.groups || []) geo.addGroup(g.start, g.count, g.materialIndex)
  return geo
}

function packTexture(tex) {
  const image = tex.image || {}
  const data = copyArray(image.data)
  const transfers = [data.buffer]
  const mipmaps = []
  for (const mip of tex.mipmaps || []) {
    if (!mip?.data || mip.data === image.data) continue
    const mipData = copyArray(mip.data)
    mipmaps.push({ data: mipData, width: mip.width, height: mip.height })
    transfers.push(mipData.buffer)
  }
  return {
    packed: {
      width: image.width || 1,
      height: image.height || 1,
      data,
      generateMipmaps: !!tex.generateMipmaps,
      wrap: tex.wrapS === THREE.RepeatWrapping,
      mipmaps: mipmaps.length ? mipmaps : null,
    },
    transfers,
  }
}

/** Pack TreeGen bark/leaf map set. */
export function packMaps(maps) {
  const albedo = packTexture(maps.albedo)
  const normal = packTexture(maps.normal)
  const orm = packTexture(maps.orm)
  return {
    packed: { albedo: albedo.packed, normal: normal.packed, orm: orm.packed },
    transfers: [...albedo.transfers, ...normal.transfers, ...orm.transfers],
  }
}

function unpackTexture(packed, kind, name) {
  const tex = new THREE.DataTexture(packed.data, packed.width, packed.height)
  tex.name = `${kind}-${name}`
  if (name === 'albedo') tex.colorSpace = THREE.SRGBColorSpace
  tex.magFilter = THREE.LinearFilter
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = packed.generateMipmaps
  if (packed.mipmaps?.length) {
    tex.generateMipmaps = false
    tex.mipmaps = [
      tex.image,
      ...packed.mipmaps.map((mip) => ({
        data: mip.data,
        width: mip.width,
        height: mip.height,
      })),
    ]
  }
  if (packed.wrap) tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export function unpackMaps(packed, kind) {
  return {
    albedo: unpackTexture(packed.albedo, kind, 'albedo'),
    normal: unpackTexture(packed.normal, kind, 'normal'),
    orm: unpackTexture(packed.orm, kind, 'orm'),
  }
}
