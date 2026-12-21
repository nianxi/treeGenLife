import * as THREE from 'three'
import { buildTree } from '../life/treeFactory.js'

/** Floating pond flora (gone entirely in winter). */
const FLOATING = [
  'Sacred Lotus',
  'White Egyptian Lotus',
  'White Water Lily',
  'Blue Star Water Lily',
  'Water Hyacinth',
]

const SWELL_AMP = 0.11
const RIPPLE_AMP = 0.04

function mulberry(seed) {
  let t = (seed + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** Soft angular noise so the shore isn't a perfect CAD ellipse. */
function shoreWarp(theta, seed) {
  const s = seed * 0.0017
  return (
    1 +
    Math.sin(theta * 2.0 + s * 1.1) * 0.055 +
    Math.sin(theta * 3.0 - s * 0.7) * 0.045 +
    Math.sin(theta * 5.0 + s * 2.3) * 0.032 +
    Math.sin(theta * 7.0 + s * 0.4) * 0.022 +
    Math.sin(theta * 11.0 - s) * 0.014
  )
}

/**
 * Irregular pond disc in XZ. Radius along each spoke is warped so the lip
 * reads like a natural shoreline, not a perfect ellipse.
 */
function makePondDisc(rx, rz, shoreSeed, radialSegs = 40, angularSegs = 96, withVertexColor = false) {
  const positions = []
  const normals = []
  const uvs = []
  const colors = []
  const unitXZ = []
  const indices = []

  positions.push(0, 0, 0)
  normals.push(0, 1, 0)
  uvs.push(0.5, 0.5)
  unitXZ.push(0, 0)
  if (withVertexColor) colors.push(0.72, 0.8, 0.88)

  for (let r = 1; r <= radialSegs; r++) {
    const rad = r / radialSegs
    for (let a = 0; a < angularSegs; a++) {
      const theta = (a / angularSegs) * Math.PI * 2
      const w = shoreWarp(theta, shoreSeed)
      // Full warp on the outer rings; keep the belly smoother.
      const blend = rad * rad
      const ww = 1 + (w - 1) * blend
      const lx = Math.cos(theta) * rad * ww
      const lz = Math.sin(theta) * rad * ww
      positions.push(lx * rx, 0, lz * rz)
      normals.push(0, 1, 0)
      uvs.push(lx * 0.5 + 0.5, lz * 0.5 + 0.5)
      unitXZ.push(lx, lz)
      if (withVertexColor) {
        // Dirty / blue-shadow ice patches — not a flat dead white.
        const patch =
          0.55 +
          0.2 * Math.sin(theta * 4 + shoreSeed) +
          0.15 * Math.sin(rad * 9 + shoreSeed * 0.01) +
          0.12 * mulberry((shoreSeed + a * 17 + r * 31) | 0)
        const cool = 0.62 + patch * 0.2
        colors.push(0.55 + patch * 0.18, 0.62 + patch * 0.2, cool)
      }
    }
  }

  for (let a = 0; a < angularSegs; a++) {
    const next = (a + 1) % angularSegs
    indices.push(0, 1 + next, 1 + a)
  }
  for (let r = 1; r < radialSegs; r++) {
    const ring = 1 + (r - 1) * angularSegs
    const nextRing = 1 + r * angularSegs
    for (let a = 0; a < angularSegs; a++) {
      const next = (a + 1) % angularSegs
      const a0 = ring + a
      const a1 = ring + next
      const b0 = nextRing + a
      const b1 = nextRing + next
      indices.push(a0, a1, b0, a1, b1, b0)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  if (withVertexColor) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  }
  geo.setIndex(indices)
  geo.computeVertexNormals()
  geo.userData.unitXZ = new Float32Array(unitXZ)
  geo.userData.rx = rx
  geo.userData.rz = rz
  geo.userData.shoreSeed = shoreSeed
  return new THREE.Mesh(geo)
}

/** Normalized distance inside the warped pond (1 = shore). */
function basinNormDist(x, z, basin) {
  const dx = (x - basin.cx) / basin.rx
  const dz = (z - basin.cz) / basin.rz
  const d = Math.hypot(dx, dz)
  if (d < 1e-6) return 0
  const ang = Math.atan2(dz, dx)
  const w = shoreWarp(ang, basin.shoreSeed)
  return d / w
}

function sampleWave(lx, lz, time) {
  const r = Math.hypot(lx, lz)
  const fade = Math.max(0, 1 - Math.min(1, r))
  const edge = fade * fade * (3 - 2 * fade)
  const swell =
    Math.sin(lx * 2.2 + time * 1.05) * Math.cos(lz * 1.7 + time * 0.8) * SWELL_AMP +
    Math.sin(lx * 1.1 - lz * 1.6 + time * 0.65) * SWELL_AMP * 0.55
  const rip =
    Math.sin(lx * 8.5 + lz * 3.0 + time * 2.2) * RIPPLE_AMP +
    Math.sin(lx * 6.2 - lz * 7.4 - time * 1.75) * RIPPLE_AMP * 0.65 +
    Math.sin((lx + lz) * 11.0 + time * 2.9) * RIPPLE_AMP * 0.35
  return (swell + rip) * edge
}

/**
 * Natural pond: irregular shore, opaque sky-tinted water, seasonal level,
 * winter ice that stays cool blue-grey (not chalk white).
 */
export function createLake(scene, { isViewBusy } = {}) {
  const root = new THREE.Group()
  root.name = 'Lake'
  root.visible = false
  scene.add(root)

  const floatRoot = new THREE.Group()
  floatRoot.name = 'LakeFloats'
  root.add(floatRoot)

  const bedMat = new THREE.MeshStandardMaterial({
    color: '#0c2f38',
    roughness: 0.96,
    metalness: 0,
  })
  const waterMat = new THREE.MeshStandardMaterial({
    color: '#2a86a0',
    emissive: '#0e3040',
    emissiveIntensity: 0.28,
    roughness: 0.2,
    metalness: 0.42,
    envMapIntensity: 1.25,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  })
  // Cool slate ice — blue-grey with soft depth, never flat dead white.
  const iceMat = new THREE.MeshStandardMaterial({
    color: '#8fa3b5',
    emissive: '#243848',
    emissiveIntensity: 0.22,
    roughness: 0.58,
    metalness: 0.12,
    envMapIntensity: 0.55,
    vertexColors: true,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
  })

  const skyColor = new THREE.Color('#5aa8d8')
  let snowCoverAmt = 0

  /** @type {THREE.Mesh | null} */
  let bed = null
  /** @type {THREE.Mesh | null} */
  let water = null
  /** @type {THREE.Mesh | null} */
  let ice = null

  /** @type {null | { cx: number, cz: number, rx: number, rz: number, depth: number, surfaceY: number, shoreSeed: number, baseSurfaceY: number }} */
  let basin = null
  let active = false
  let seasonIndex = 1
  let baseSeed = 1
  let waveTime = 0
  /** @type {Array<{ group: THREE.Group, mesh: THREE.Object3D, u: number, v: number, phase: number }>} */
  let floats = []
  let floatEpoch = 0
  /** @type {Array<object>} */
  let pendingFloats = []

  function disposeMesh(mesh) {
    if (!mesh) return
    root.remove(mesh)
    mesh.geometry.dispose()
  }

  /** Thin sheet above the waterline — keep tiny so banks can sit flush. */
  const WATER_SHEET = 0.02
  /** Nudge the drawable sheet under the berm lip so shore seams don't flash. */
  const WATER_SINK = 0.045
  /** Slight radial overflow — tuck the rim into the bank mesh. */
  const WATER_OVERFLOW = 1.055

  /** Season waterline offset from the bank reference (negative = drawdown). */
  function levelOffset(season) {
    if (season === 0) return 0.06 // spring — high
    if (season === 1) return 0.04 // summer — still full
    if (season === 2) return -0.12 // late summer / autumn drawdown
    return 0.02 // winter ice sits a touch under peak
  }

  /** Peak water plane Y (spring + sheet) — banks must meet or exceed this. */
  function peakWaterY() {
    if (!basin) return 0
    return basin.baseSurfaceY + levelOffset(0) + WATER_SHEET
  }

  function applyWaterLevel() {
    if (!basin || !water || !ice || !bed) return
    const y = basin.baseSurfaceY + levelOffset(seasonIndex)
    basin.surfaceY = y
    // Overflow + sink: sheet bites into the berm instead of floating above a gap.
    const sheetY = y + WATER_SHEET - WATER_SINK
    water.position.set(basin.cx, sheetY, basin.cz)
    water.scale.set(WATER_OVERFLOW, 1, WATER_OVERFLOW)
    ice.position.set(basin.cx, sheetY + 0.01, basin.cz)
    ice.scale.set(WATER_OVERFLOW, 1, WATER_OVERFLOW)
    bed.position.set(basin.cx, y - 1.05, basin.cz)
    bed.scale.set(0.98, 1, 0.98)
  }

  function deformWater() {
    if (!water || !basin) return
    const pos = water.geometry.attributes.position
    const nrm = water.geometry.attributes.normal
    const unit = water.geometry.userData.unitXZ
    const rx = basin.rx
    const rz = basin.rz
    const t = waveTime
    const frozen = seasonIndex === 3
    const arr = pos.array
    const nArr = nrm.array
    for (let i = 0, v = 0; i < arr.length; i += 3, v += 2) {
      const lx = unit[v]
      const lz = unit[v + 1]
      const h = frozen ? 0 : sampleWave(lx, lz, t)
      arr[i] = lx * rx
      arr[i + 1] = h
      arr[i + 2] = lz * rz
      if (frozen) {
        nArr[i] = 0
        nArr[i + 1] = 1
        nArr[i + 2] = 0
      } else {
        const eps = 0.02
        const dx = (sampleWave(lx + eps, lz, t) - sampleWave(lx - eps, lz, t)) / (eps * 2)
        const dz = (sampleWave(lx, lz + eps, t) - sampleWave(lx, lz - eps, t)) / (eps * 2)
        const inv = 1 / Math.hypot(dx, 1, dz)
        nArr[i] = -dx * inv
        nArr[i + 1] = inv
        nArr[i + 2] = -dz * inv
      }
    }
    pos.needsUpdate = true
    nrm.needsUpdate = true
    water.geometry.computeBoundingSphere()
  }

  function attachFloat(item) {
    floatRoot.add(item.group)
    floats.push(item)
    layoutFloats()
  }

  function flushPendingFloats() {
    if (!pendingFloats.length || isViewBusy?.()) return
    const ready = pendingFloats
    pendingFloats = []
    for (const item of ready) attachFloat(item)
  }

  function clearFloats() {
    floatEpoch += 1
    for (const item of pendingFloats) {
      item.mesh?.dispose?.()
      item.group?.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.()
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.())
          else obj.material?.dispose?.()
        }
      })
    }
    pendingFloats = []
    for (const item of floats) {
      floatRoot.remove(item.group)
      item.mesh?.dispose?.()
      item.group.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.()
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.())
          else obj.material?.dispose?.()
        }
      })
    }
    floats = []
  }

  function rebuildFloats() {
    clearFloats()
    if (!active || !basin || seasonIndex === 3) return

    const epoch = floatEpoch
    const count = 5 + Math.floor(mulberry(baseSeed + 19) * 4)
    for (let i = 0; i < count; i++) {
      const species = FLOATING[Math.floor(mulberry(baseSeed + i * 41) * FLOATING.length) % FLOATING.length]
      const ang = mulberry(baseSeed + i * 17) * Math.PI * 2
      const rad = 0.08 + mulberry(baseSeed + i * 29) * 0.4
      const w = shoreWarp(ang, basin.shoreSeed)
      const lx = Math.cos(ang) * rad * (0.7 + 0.3 * w)
      const lz = Math.sin(ang) * rad * (0.7 + 0.3 * w)
      const yaw = mulberry(baseSeed + i * 7) * Math.PI * 2
      const want = 0.2 + mulberry(baseSeed + i) * 0.18
      const phase = mulberry(baseSeed + i * 13) * Math.PI * 2
      buildTree(
        {
          species,
          seed: (baseSeed + i * 97) | 0,
          detail: 'balanced',
          resolution: 128,
        },
        { priority: 'low' },
      )
        .then((mesh) => {
          if (epoch !== floatEpoch || !active || !basin) {
            mesh.dispose?.()
            return
          }
          mesh.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = false
              obj.receiveShadow = false
            }
          })
          mesh.updateMatrixWorld(true)
          const box = new THREE.Box3().setFromObject(mesh)
          const size = new THREE.Vector3()
          box.getSize(size)
          const tall = Math.max(size.y, 0.05)
          mesh.scale.setScalar(Math.max(0.04, want / tall))
          mesh.updateMatrixWorld(true)
          box.setFromObject(mesh)
          const minY = box.min.y

          const group = new THREE.Group()
          group.add(mesh)
          mesh.position.y -= minY
          group.rotation.y = yaw
          const item = {
            group,
            mesh,
            u: lx,
            v: lz,
            phase,
          }
          if (isViewBusy?.()) pendingFloats.push(item)
          else attachFloat(item)
        })
        .catch((err) => {
          if (String(err?.message || err) !== 'cancelled') {
            console.warn('lake float failed', species, err)
          }
        })
    }
  }

  function layoutFloats() {
    if (!basin) return
    const frozen = seasonIndex === 3
    for (const item of floats) {
      const x = basin.cx + item.u * basin.rx
      const z = basin.cz + item.v * basin.rz
      const wave = frozen ? 0 : sampleWave(item.u, item.v, waveTime + item.phase * 0.12)
      item.group.position.set(x, basin.surfaceY + 0.08 + wave * 0.85, z)
      item.group.rotation.x = frozen ? 0 : wave * 0.25
      item.group.rotation.z = frozen ? 0 : -wave * 0.2
    }
  }

  function applySeasonLook(nextSeason) {
    seasonIndex = nextSeason | 0
    const frozen = seasonIndex === 3
    if (water) water.visible = active && !frozen
    if (ice) ice.visible = active && frozen
    if (bed) bed.visible = active
    applyWaterLevel()
    if (frozen) {
      clearFloats()
      deformWater()
      // Snow dusts the ice cooler, but keep blue-grey — never chalk.
      const dust = Math.min(1, snowCoverAmt)
      iceMat.color.setRGB(
        THREE.MathUtils.lerp(0.56, 0.72, dust),
        THREE.MathUtils.lerp(0.64, 0.78, dust),
        THREE.MathUtils.lerp(0.72, 0.84, dust),
      )
      iceMat.emissive.setRGB(0.12, 0.18, 0.26)
      iceMat.emissiveIntensity = 0.2 + dust * 0.08
      iceMat.roughness = 0.52 + dust * 0.12
    } else if (active && floats.length === 0) {
      rebuildFloats()
    } else {
      layoutFloats()
    }
    if (!frozen) {
      if (seasonIndex === 0) {
        waterMat.color.set('#2e92b0')
        waterMat.roughness = 0.18
      } else if (seasonIndex === 2) {
        // Autumn drawdown — a bit murkier / greener.
        waterMat.color.set('#2a6f78')
        waterMat.roughness = 0.28
      } else {
        waterMat.color.set('#268a9c')
        waterMat.roughness = 0.2
      }
      waterMat.emissive.copy(skyColor).multiplyScalar(0.18)
    }
  }

  function setSnowCover(amount = 0) {
    snowCoverAmt = Math.max(0, Math.min(1, amount))
    if (seasonIndex === 3) applySeasonLook(3)
  }

  function setSkyReflection(opts = {}) {
    if (opts.envMap !== undefined) {
      waterMat.envMap = opts.envMap
      iceMat.envMap = opts.envMap
      waterMat.needsUpdate = true
      iceMat.needsUpdate = true
    }
    if (opts.skyColor != null) {
      skyColor.set(opts.skyColor)
      if (seasonIndex !== 3) {
        waterMat.emissive.copy(skyColor).multiplyScalar(0.18)
      }
    }
    if (opts.intensity != null) {
      waterMat.envMapIntensity = opts.intensity
      iceMat.envMapIntensity = opts.intensity * 0.4
    }
  }

  function rebuildMeshes(rx, rz, shoreSeed) {
    disposeMesh(bed)
    disposeMesh(water)
    disposeMesh(ice)

    bed = makePondDisc(rx * 0.97, rz * 0.97, shoreSeed, 24, 64, false)
    bed.material = bedMat
    bed.receiveShadow = true
    root.add(bed)

    water = makePondDisc(rx, rz, shoreSeed, 42, 108, false)
    water.material = waterMat
    water.receiveShadow = true
    water.renderOrder = 3
    root.add(water)

    ice = makePondDisc(rx, rz, shoreSeed, 28, 72, true)
    ice.material = iceMat
    ice.receiveShadow = true
    ice.visible = false
    ice.renderOrder = 3
    root.add(ice)
  }

  /**
   * @param {boolean} on
   * @param {number} seed
   * @param {(x:number,z:number)=>number} sampleGround
   * @param {{ compact?: boolean }} [options]
   */
  function setActive(on, seed = 1, sampleGround = () => 0, options = {}) {
    active = !!on
    baseSeed = seed | 0
    root.visible = active
    if (!active) {
      basin = null
      clearFloats()
      disposeMesh(bed)
      disposeMesh(water)
      disposeMesh(ice)
      bed = water = ice = null
      return null
    }

    const compact = !!options.compact
    const side = mulberry(baseSeed + 3) > 0.5 ? 1 : -1
    // Mountain ponds stay smaller / closer so the berm can bank the shelf.
    const rx = (compact ? 7.0 : 9.2) + mulberry(baseSeed + 11) * (compact ? 1.4 : 2.0)
    const rz = (compact ? 5.2 : 6.8) + mulberry(baseSeed + 13) * (compact ? 1.2 : 1.8)
    // Keep a clear root pad between trunk and shore (esp. alpine shelves).
    const nearGap = (compact ? 4.0 : 2.2) + mulberry(baseSeed + 5) * 0.7
    const cx = (nearGap + rx) * side
    const cz = 0.3 + mulberry(baseSeed + 9) * 1.8
    const shoreSeed = (baseSeed * 7919 + 104729) | 0

    // Rim + interior samples — alpine shelves vary a lot across one pond.
    const samples = []
    const rimN = 20
    for (let i = 0; i < rimN; i++) {
      const a = (i / rimN) * Math.PI * 2
      const w = shoreWarp(a, shoreSeed)
      samples.push(sampleGround(cx + Math.cos(a) * rx * w * 0.97, cz + Math.sin(a) * rz * w * 0.97))
      if (i % 2 === 0) {
        samples.push(sampleGround(cx + Math.cos(a) * rx * w * 0.55, cz + Math.sin(a) * rz * w * 0.55))
      }
    }
    samples.push(sampleGround(cx, cz))
    samples.sort((a, b) => a - b)
    // Prefer a mid-high bank — not the extreme peak (which floats over the far shore).
    const bank = samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.55))]
    const low = samples[Math.floor(samples.length * 0.2)]
    const spread = Math.max(0, bank - low)
    const baseSurfaceY = bank - 0.04
    const depth = (compact ? 1.45 : 1.7) + Math.min(1.2, spread * 0.28)
    basin = { cx, cz, rx, rz, depth, surfaceY: baseSurfaceY, baseSurfaceY, shoreSeed }

    rebuildMeshes(rx, rz, shoreSeed)
    applyWaterLevel()

    waveTime = 0
    deformWater()
    applySeasonLook(seasonIndex)
    rebuildFloats()
    return basin
  }

  function update(dt, _lifeProgress, nextSeason = seasonIndex) {
    if (!active) return
    flushPendingFloats()
    if ((nextSeason | 0) !== seasonIndex) applySeasonLook(nextSeason)
    if (seasonIndex !== 3) {
      waveTime += Math.max(0, dt) * 1.25
      deformWater()
      layoutFloats()
    }
  }

  function getBasin() {
    return basin
  }

  function isActive() {
    return active
  }

  function carveHeight(x, z, baseH) {
    if (!basin) return baseH
    const d = basinNormDist(x, z, basin)
    // Extra-wide apron on steep ground — berm must visually contain the sheet.
    const apron = 1.48
    if (d >= apron) return baseH

    const under = Math.max(0, 1 - Math.min(1, d))
    // Brim sits above the peak water plane so the sheet never reads as floating.
    const brim = peakWaterY() + 0.06
    const wet = peakWaterY() - 0.32 - basin.depth * under * under

    // Deep bowl interior.
    if (d <= 0.86) return wet

    // Climb from floor up to the containing bank under / at the waterline.
    if (d <= 1.02) {
      const t = smoothstep(0.86, 1.02, d)
      return wet + (brim - wet) * t
    }

    // Outside: raise (or trim) hillside to the brim — critical on alpine shelves.
    const t = 1 - smoothstep(1.02, apron, d)
    return baseH + (brim - baseH) * t
  }

  function dispose() {
    clearFloats()
    disposeMesh(bed)
    disposeMesh(water)
    disposeMesh(ice)
    bed = water = ice = null
    scene.remove(root)
    bedMat.dispose()
    waterMat.dispose()
    iceMat.dispose()
  }

  return {
    setActive,
    update,
    getBasin,
    isActive,
    carveHeight,
    applySeasonLook,
    setSkyReflection,
    setSnowCover,
    dispose,
    root,
  }
}
