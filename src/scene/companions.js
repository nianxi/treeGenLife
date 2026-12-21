import * as THREE from 'three'
import { buildRock, buildTree, cancelLowPriorityBuilds } from '../life/treeFactory.js'

/** Seasonal understory drawn from TreeGen flowers, fungi, ferns, shrubs, moss. */
const FLOWERS = [
  'Oxeye Daisy',
  'Common Poppy',
  'Black-eyed Susan',
  'Cornflower',
  'California Poppy',
  'Royal Bluebell',
  'Garden Cosmos',
  'Purple Coneflower',
  'Common Yarrow',
  'Large-leaved Lupine',
]

const FUNGI = [
  'Fly Agaric',
  'Porcini',
  'Golden Chanterelle',
  'Common Morel',
  'Shaggy Ink Cap',
  'Common Puffball',
  'Turkey Tail',
  'Oyster Mushroom',
]

const FERNS = ['Bracken', 'Lady Fern']

const SHRUBS = [
  'Common Heather',
  'Winterberry',
  'Northern Bush-honeysuckle',
  'Black Chokeberry',
  'Lingonberry',
  'Bearberry',
]

const MOSS = ['Cushion Moss', 'Haircap Moss']

/** Shore / wetland understory when the main tree is riparian. */
const SHORE = [
  'Umbrella Sedge',
  'African Reed',
  'Broadleaf Cattail',
  'Common Bulrush',
  'Lady Fern',
  'Bracken',
  'Cushion Moss',
  'Haircap Moss',
]

/** Season → lakeside plants (no floating pads — those live on the lake mesh). */
const LAKE_SEASON_POOLS = [
  // 春 — soft reeds + moss, a few wet meadow flowers
  [...SHORE, ...SHORE, 'Common Yarrow', 'Large-leaved Lupine', 'Oxeye Daisy', 'Cushion Moss'],
  // 夏 — dense cattails / sedge
  [...SHORE, 'Umbrella Sedge', 'Broadleaf Cattail', 'African Reed', 'Bearberry'],
  // 秋 — reeds hold; fewer blooms
  ['Broadleaf Cattail', 'Common Bulrush', 'African Reed', 'Umbrella Sedge', 'Winterberry', 'Bracken'],
  // 冬 — sparse hardy shore only (water plants are cleared by the lake)
  ['Cushion Moss', 'Haircap Moss', 'Common Heather', 'Bearberry'],
]

const LAKE_SEASON_COUNTS = [
  [8, 12],
  [7, 11],
  [5, 8],
  [2, 3],
]

/** Yard stones from TreeGen rock presets (skip cliff-scale formations). */
const ROCKS = [
  'Granite Boulder',
  'River Basalt',
  'Glacial Erratic',
  'Limestone Outcrop',
  'Conglomerate Boulder',
  'Banded Gneiss',
  'Volcanic Scoria',
  'Speckled Diorite',
]

/** Season → weighted name pools (not only flowers). */
const SEASON_POOLS = [
  // 春 — flush of bloom + ferns + a few moss cushions
  [...FLOWERS, ...FLOWERS, ...FERNS, ...MOSS, 'Fly Agaric', 'Common Heather'],
  // 夏 — flowers, shrubs, ferns
  [...FLOWERS, ...SHRUBS, ...FERNS, 'Bearberry', 'Lingonberry'],
  // 秋 — fungi take the floor; leftover stems + berry shrubs
  [...FUNGI, ...FUNGI, 'Purple Coneflower', 'Common Yarrow', 'Winterberry', 'Bracken', 'Turkey Tail'],
  // 冬 — hardy evergreen shrubs, moss, shelf fungi
  ['Winterberry', 'Common Heather', 'Cushion Moss', 'Haircap Moss', 'Turkey Tail', 'Bearberry'],
]

/** Real seconds for one understory life at speed 1 (main tree is ~108s). */
const LIFE_SECONDS = 9

/** Season → [min, max] living props around the tree. */
const SEASON_COUNTS = [
  [10, 16], // 春
  [8, 12], // 夏
  [5, 9], // 秋
  [2, 4], // 冬
]

function mulberry(seed) {
  let t = (seed + 0x6d2b79f5) | 0
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

function kindOf(species) {
  if (FUNGI.includes(species)) return 'fungus'
  if (MOSS.includes(species)) return 'moss'
  if (FERNS.includes(species)) return 'fern'
  if (SHRUBS.includes(species)) return 'shrub'
  if (SHORE.includes(species) || /reed|sedge|cattail|bulrush|lotus|lily|hyacinth/i.test(species)) {
    return 'shore'
  }
  return 'flower'
}

function pickSpecies(seed, seasonIndex = 0, riparian = false) {
  const pools = riparian ? LAKE_SEASON_POOLS : SEASON_POOLS
  const pool = pools[Math.max(0, Math.min(3, seasonIndex | 0))] || FLOWERS
  return pool[Math.floor(mulberry(seed) * pool.length) % pool.length]
}

function countForSeason(seasonIndex, seed, riparian = false) {
  const table = riparian ? LAKE_SEASON_COUNTS : SEASON_COUNTS
  const [lo, hi] = table[Math.max(0, Math.min(3, seasonIndex | 0))] || table[0]
  return lo + Math.floor(mulberry(seed + seasonIndex * 97) * (hi - lo + 1))
}

/** Life phases: sprout → bloom → wilt (hold size) → shrink away. */
const WITHER_START = 0.56
const SHRINK_START = 0.8

function phaseOf(kind, progress) {
  if (kind === 'fungus' || kind === 'moss' || kind === 'shore') {
    return progress < WITHER_START ? 'live' : 'wilt'
  }
  if (progress < 0.48) return 'sprout'
  if (progress < WITHER_START) return 'bloom'
  return 'wilt'
}

function phaseKey(kind, progress) {
  const p = phaseOf(kind, progress)
  if (p === 'sprout' || p === 'live') return 0
  if (p === 'bloom') return 1
  return 2
}

function recipeFor(species, seed, lifeProgress, phase = 'bloom') {
  const kind = kindOf(species)
  const wilt = phase === 'wilt'
  // Nature / aquatic assets ship as presets — no growth block needed.
  if (kind === 'fungus' || kind === 'moss' || kind === 'shore') {
    return {
      species,
      seed: seed | 0,
      detail: 'balanced',
      resolution: 128,
      // Dry / spent look for the wilt hold before they shrink away.
      ...(wilt ? { weathering: 0.85, lichen: 0.05 } : {}),
    }
  }

  const age = Math.max(1, Math.round(1 + Math.min(0.92, lifeProgress) * 7))
  const base = {
    species,
    seed: seed | 0,
    detail: 'balanced',
    resolution: 128,
    growth: {
      age,
      soil: 'loam',
      water: wilt ? 18 : 55,
      sunlight: wilt ? 40 : 70,
      fertility: wilt ? 28 : 72,
      wind: wilt ? 35 : 12,
      terrain: 'level',
    },
  }
  if (wilt) {
    // Brown / bare first — shrink happens later via group scale, not here.
    if (kind === 'flower' || kind === 'fern') {
      base.habit = 'dead'
      base.density = 0.06
      base.autumn = 1
      base.droop = Math.max(base.droop ?? 0.2, 0.75)
    } else if (kind === 'shrub') {
      base.habit = 'winter'
      base.density = 0.32
      base.autumn = 0.9
      base.droop = Math.max(base.droop ?? 0.15, 0.55)
    }
  } else if (phase === 'sprout') {
    base.density = (base.density ?? 1) * 0.55
  }
  return base
}

/** Push leaf / bark colors toward dry straw once wilted. */
function applyWiltTint(mesh, amount = 1) {
  if (!mesh || amount <= 0) return
  const dry = new THREE.Color('#7a6a3e')
  const straw = new THREE.Color('#a89058')
  mesh.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      if (!m?.color) continue
      if (!m.userData._baseColor) m.userData._baseColor = m.color.clone()
      const target = /leaf|foliage|petal|flower/i.test(obj.name || '') ? straw : dry
      m.color.copy(m.userData._baseColor).lerp(target, amount)
    }
  })
}

function displayHeight(kind, stageProgress) {
  if (kind === 'fungus') return 0.09 + stageProgress * 0.1
  if (kind === 'moss') return 0.05 + stageProgress * 0.05
  if (kind === 'fern') return 0.32 + stageProgress * 0.38
  if (kind === 'shrub') return 0.5 + stageProgress * 0.55
  if (kind === 'shore') return 0.45 + stageProgress * 0.85
  return 0.35 + stageProgress * 0.45
}

/**
 * Seasonal understory + a fixed rock scatter from TreeGen presets.
 * Plants cycle birth → death; rocks stay for the whole life.
 */
export function createCompanions(scene, { terrainHeight, getLakeBasin, isViewBusy } = {}) {
  const root = new THREE.Group()
  root.name = 'Companions'
  scene.add(root)

  const rockRoot = new THREE.Group()
  rockRoot.name = 'YardRocks'
  scene.add(rockRoot)

  /** @type {Array<object>} */
  let slots = []
  /** @type {Array<{ group: THREE.Group, x: number, z: number }>} */
  let rocks = []
  let active = false
  let baseSeed = 1
  let seasonIndex = 0
  let targetCount = 0
  let nextSlotId = 0
  let rebuildBudget = 0
  let riparian = false
  let buildEpoch = 0

  function heightAt(x, z, lifeProgress = 0.2, season = 1, ageYears = 10) {
    if (typeof terrainHeight === 'function') {
      return terrainHeight(x, z, lifeProgress, season, ageYears)
    }
    return 0
  }

  /**
   * Even ring layout. `i` must be an index in [0, count) for the *current*
   * cohort — a growing global id aliases angles and stacks plants later.
   */
  function placeOnRing(i, count, seed, gen = 0, radiusBias = 0) {
    const n = Math.max(1, count | 0)
    const idx = ((i % n) + n) % n
    const rings = n > 12 ? 3 : n > 6 ? 2 : 1
    const ring = idx % rings
    const onRing = Math.floor(idx / rings)
    const perRing = Math.max(1, Math.ceil(n / rings))
    const jitter =
      (mulberry(seed + idx * 19 + gen * 91) - 0.5) * (1.1 / perRing) * Math.PI * 2
    const a = ((onRing + 0.5) / perRing) * Math.PI * 2 + jitter + ring * 0.31
    const r =
      2.0 + ring * 1.2 + mulberry(seed + idx * 31 + gen * 53) * 1.55 + radiusBias
    return {
      x: Math.cos(a) * r,
      z: Math.sin(a) * r,
      yaw: mulberry(seed + idx * 47 + gen * 17) * Math.PI * 2,
    }
  }

  /**
   * Lakeside plants sit on the bank between the trunk and the near shore —
   * never in the water, never scattered around the far side of the pond.
   */
  function placeOnShore(i, count, seed, gen = 0) {
    const basin = typeof getLakeBasin === 'function' ? getLakeBasin() : null
    if (!basin) return placeOnRing(i, count, seed, gen, 0.4)
    const n = Math.max(1, count | 0)
    const idx = ((i % n) + n) % n
    // Arc on the lake face that looks toward the tree at the origin.
    const towardTree = Math.atan2(-basin.cz, -basin.cx)
    const arc = Math.PI * 0.7
    const t = (idx + 0.5) / n - 0.5
    const jitter = (mulberry(seed + idx * 19 + gen * 7) - 0.5) * 0.35
    const a = towardTree + t * arc + jitter

    const shoreSeed = basin.shoreSeed ?? ((seed * 7919 + 104729) | 0)
    const warp =
      1 +
      Math.sin(a * 2.0 + shoreSeed * 0.0017) * 0.055 +
      Math.sin(a * 3.0 - shoreSeed * 0.0012) * 0.045 +
      Math.sin(a * 5.0 + shoreSeed * 0.0039) * 0.032
    // Outside the water sheet, then ease toward the trunk so the cluster hugs the bank.
    const rim = (1.08 + mulberry(seed + idx * 31 + gen) * 0.14) * warp
    let x = basin.cx + Math.cos(a) * basin.rx * rim
    let z = basin.cz + Math.sin(a) * basin.rz * rim
    const pull = 0.22 + mulberry(seed + idx * 53 + gen) * 0.28
    x += (0 - x) * pull
    z += (0 - z) * pull
    // Keep clear of the trunk flare and still outside the pond.
    const dist = Math.hypot(x, z)
    if (dist < 1.7) {
      const s = 1.7 / Math.max(1e-4, dist)
      x *= s
      z *= s
    }
    const dx = (x - basin.cx) / basin.rx
    const dz = (z - basin.cz) / basin.rz
    const d = Math.hypot(dx, dz) / Math.max(0.5, warp)
    if (d < 1.06) {
      const push = 1.1 / Math.max(1e-4, d)
      x = basin.cx + dx * basin.rx * push
      z = basin.cz + dz * basin.rz * push
    }
    return {
      x,
      z,
      yaw: towardTree + Math.PI + mulberry(seed + idx * 47) * 0.8,
    }
  }

  function placeSlot(i, count, seed, gen = 0) {
    return riparian ? placeOnShore(i, count, seed, gen) : placeOnRing(i, count, seed, gen)
  }

  function applySlotPose(slot, pos, lifeProgress = 0.2) {
    slot.x = pos.x
    slot.z = pos.z
    slot.yaw = pos.yaw
    slot.group.rotation.y = pos.yaw
    slot.group.position.set(pos.x, heightAt(pos.x, pos.z, lifeProgress, seasonIndex), pos.z)
  }

  function clearSlot(slot) {
    if (slot.readyMesh) {
      slot.readyMesh.dispose?.()
      slot.readyMesh = null
    }
    if (slot.mesh) {
      slot.group.remove(slot.mesh)
      slot.mesh.dispose?.()
      slot.mesh = null
    }
    slot.displayedKey = ''
  }

  function attachCompanionMesh(slot, mesh, key, phase, ageKey, stageProgress) {
    mesh.traverse((obj) => {
      if (obj.isMesh) {
        // Companions casting shadows tank orbit FPS next to a dense spruce.
        obj.castShadow = false
        obj.receiveShadow = false
      }
    })
    if (phase === 'wilt') applyWiltTint(mesh, 0.85)
    const h = Math.max(0.08, mesh.parameters?.height || 0.4)
    // Keep wilt height close to bloom so they don't "pop" smaller before the shrink phase.
    const target = displayHeight(slot.kind, ageKey === 2 ? 0.7 : stageProgress)
    mesh.scale.setScalar(Math.max(0.05, target / h))
    clearSlot(slot)
    slot.mesh = mesh
    slot.group.add(mesh)
    slot.displayedKey = key
    slot.pendingBuild = false
  }

  function removeSlot(slot) {
    clearSlot(slot)
    root.remove(slot.group)
  }

  function clearRocks() {
    for (const rock of rocks) {
      rock.group.traverse((obj) => {
        if (obj.isMesh) {
          obj.geometry?.dispose?.()
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.())
          else obj.material?.dispose?.()
        }
      })
      rock.mesh?.dispose?.()
      rockRoot.remove(rock.group)
    }
    rocks = []
  }

  function clearAll() {
    buildEpoch += 1
    cancelLowPriorityBuilds()
    for (const slot of slots) removeSlot(slot)
    slots = []
    clearRocks()
    active = false
    targetCount = 0
  }

  function scatterRocks(seed) {
    clearRocks()
    const epoch = buildEpoch
    const count = Math.floor(mulberry(seed + 71) * 3) // 0–2
    for (let i = 0; i < count; i++) {
      const species = ROCKS[Math.floor(mulberry(seed + i * 29) * ROCKS.length) % ROCKS.length]
      const pos = placeOnRing(i, count, seed + 901, i, 1.35 + mulberry(seed + i * 7) * 1.8)
      const h = 0.5 + mulberry(seed + i * 41) * 0.65
      const recipe = {
        species,
        seed: (seed + i * 113) | 0,
        height: h,
        detail: 'balanced',
        resolution: 128,
        lichen: 0.15 + mulberry(seed + i * 53) * 0.45,
        variant: mulberry(seed + i * 67) > 0.55 ? 'worn' : 'natural',
      }
      const yaw = pos.yaw
      const bury = 0.04 + mulberry(seed + i * 11) * 0.06
      buildRock(recipe)
        .then((mesh) => {
          if (epoch !== buildEpoch) {
            mesh.dispose?.()
            return
          }
          mesh.traverse((obj) => {
            if (obj.isMesh) {
              obj.castShadow = true
              obj.receiveShadow = true
            }
          })
          const group = new THREE.Group()
          group.position.set(pos.x, heightAt(pos.x, pos.z), pos.z)
          group.rotation.y = yaw
          // Nestle slightly into the soil.
          group.position.y -= bury
          group.add(mesh)
          rockRoot.add(group)
          rocks.push({ group, mesh, x: pos.x, z: pos.z })
        })
        .catch((err) => {
          if (String(err?.message || err) !== 'cancelled') console.warn('rock failed', species, err)
        })
    }
  }

  function makeSlot(ringIndex, seed, season) {
    const pos = placeSlot(ringIndex, Math.max(targetCount, 1), seed, 0)
    const group = new THREE.Group()
    group.position.set(pos.x, heightAt(pos.x, pos.z), pos.z)
    group.rotation.y = pos.yaw
    group.scale.setScalar(0.01)
    root.add(group)
    const species = pickSpecies(seed + ringIndex * 17, season, riparian)
    const kind = kindOf(species)
    const lifeMul =
      kind === 'fungus' ? 0.85 : kind === 'shrub' ? 1.25 : kind === 'moss' ? 1.4 : kind === 'shore' ? 1.15 : 1
    const lifeSpan = LIFE_SECONDS * lifeMul * (0.7 + mulberry(seed + ringIndex * 13) * 0.55)
    const age =
      season === 3
        ? mulberry(seed + ringIndex * 29) * lifeSpan * 0.35
        : mulberry(seed + ringIndex * 29) * lifeSpan * 0.45
    return {
      group,
      mesh: null,
      species,
      kind,
      seed: seed + ringIndex * 97 + nextSlotId * 3,
      x: pos.x,
      z: pos.z,
      age,
      lifeSpan,
      displayedKey: '',
      rebuilding: false,
      yaw: pos.yaw,
      gen: 0,
      pendingBuild: true,
    }
  }

  function rebuildSlot(slot, force = false) {
    if (slot.rebuilding) return false
    const progress = Math.min(1, slot.age / slot.lifeSpan)
    const ageKey = phaseKey(slot.kind, progress)
    const phase = phaseOf(slot.kind, progress)
    const key = `${slot.species}-${slot.gen}-${ageKey}`
    if (!force && !slot.pendingBuild && key === slot.displayedKey) return false
    slot.rebuilding = true
    const epoch = buildEpoch
    const stageProgress = ageKey === 0 ? 0.2 : ageKey === 1 ? 0.65 : 0.88
    const recipe = recipeFor(slot.species, slot.seed + slot.gen * 13, stageProgress, phase)
    buildTree(recipe, { priority: 'low' })
      .then((mesh) => {
        if (epoch !== buildEpoch || !slots.includes(slot)) {
          mesh.dispose?.()
          return
        }
        if (isViewBusy?.()) {
          if (slot.readyMesh) slot.readyMesh.dispose?.()
          slot.readyMesh = mesh
          slot.readyKey = key
          slot.readyPhase = phase
          slot.readyAgeKey = ageKey
          slot.readyStage = stageProgress
          return
        }
        attachCompanionMesh(slot, mesh, key, phase, ageKey, stageProgress)
      })
      .catch((err) => {
        if (String(err?.message || err) !== 'cancelled') {
          console.warn('companion failed', slot.species, err)
        }
        slot.pendingBuild = false
      })
      .finally(() => {
        slot.rebuilding = false
      })
    return true
  }

  function respawnSlot(slot) {
    slot.gen += 1
    const idx = Math.max(0, slots.indexOf(slot))
    const pos = placeSlot(
      idx,
      Math.max(targetCount, slots.length, 1),
      baseSeed + seasonIndex * 17,
      slot.gen,
    )
    applySlotPose(slot, pos)
    slot.species = pickSpecies(slot.seed + slot.gen * 23, seasonIndex, riparian)
    slot.kind = kindOf(slot.species)
    const lifeMul =
      slot.kind === 'fungus'
        ? 0.85
        : slot.kind === 'shrub'
          ? 1.25
          : slot.kind === 'moss'
            ? 1.4
            : slot.kind === 'shore'
              ? 1.15
              : 1
    slot.lifeSpan = LIFE_SECONDS * lifeMul * (0.65 + mulberry(slot.seed + slot.gen * 5) * 0.55)
    if (seasonIndex === 3) slot.lifeSpan *= 0.75
    slot.age = 0
    slot.group.rotation.x = 0
    slot.group.rotation.z = 0
    slot.pendingBuild = true
  }

  /** Boot / hard reset only — never call this on a live season flip. */
  function syncPopulation(season) {
    targetCount = countForSeason(season, baseSeed + season * 131, riparian)
    while (slots.length > targetCount) {
      const slot = slots.pop()
      removeSlot(slot)
    }
    while (slots.length < targetCount) {
      nextSlotId += 1
      const slot = makeSlot(slots.length, baseSeed, season)
      slots.push(slot)
    }
  }

  /**
   * Soft season handoff: survivors keep their seats and wilt out; newcomers
   * sprout into free ring slots. No instant redistribute / species snap.
   */
  function beginSeasonHandoff(season) {
    seasonIndex = season
    targetCount = countForSeason(season, baseSeed + season * 131, riparian)

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      const remain = Math.max(0.05, slot.lifeSpan - slot.age)
      // Finish current lives sooner so the new pool arrives over a few seconds.
      const hurry = 0.22 + mulberry(slot.seed + season * 19 + i * 7) * 0.38
      slot.lifeSpan = slot.age + Math.max(0.6, remain * hurry)
      slot.retiring = slots.length - i > targetCount
      if (slot.retiring) {
        slot.lifeSpan = slot.age + 0.5 + mulberry(slot.seed + 3) * 1.1
      }
    }

    // Queue newcomers one index at a time; meshes still stagger via rebuildBudget.
    while (slots.length < targetCount) {
      nextSlotId += 1
      const slot = makeSlot(slots.length, baseSeed, season)
      slot.age = 0
      slots.push(slot)
    }
  }

  function start(mainSeed = 1, initialSeason = 0, opts = {}) {
    clearAll()
    riparian = !!opts.riparian
    baseSeed = (mainSeed | 0) * 17 + 401
    nextSlotId = 0
    seasonIndex = initialSeason | 0
    active = true
    scatterRocks(baseSeed + 44)
    syncPopulation(seasonIndex)
  }

  function stop() {
    clearAll()
  }

  function update(dt, speed = 1, lifeProgress = 0.2, nextSeason = 1, ageYears = 10) {
    if (!active) return

    if (nextSeason !== seasonIndex) {
      beginSeasonHandoff(nextSeason)
    }

    for (const rock of rocks) {
      rock.group.position.y =
        heightAt(rock.x, rock.z, lifeProgress, seasonIndex, ageYears) - 0.05
    }

    if (!isViewBusy?.()) {
      for (const slot of slots) {
        if (!slot.readyMesh) continue
        const mesh = slot.readyMesh
        slot.readyMesh = null
        attachCompanionMesh(
          slot,
          mesh,
          slot.readyKey,
          slot.readyPhase,
          slot.readyAgeKey,
          slot.readyStage,
        )
      }
    }

    rebuildBudget = 1
    for (const slot of slots) {
      if (rebuildBudget <= 0) break
      if (slot.pendingBuild || slot.displayedKey === '') {
        if (rebuildSlot(slot, true)) rebuildBudget--
      }
    }

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i]
      slot.age += dt * speed
      const progress = Math.min(1, slot.age / slot.lifeSpan)

      const y = heightAt(slot.x, slot.z, lifeProgress, seasonIndex, ageYears)
      slot.group.position.y = y

      // Grow up → hold through wilt → only then shrink away.
      let scale = 1
      if (progress < 0.14) scale = 0.08 + (progress / 0.14) * 0.92
      else if (progress >= SHRINK_START) {
        scale = Math.max(0.02, 1 - (progress - SHRINK_START) / (1 - SHRINK_START))
      }
      if (seasonIndex === 3 && progress < WITHER_START) scale *= 0.78
      slot.group.scale.setScalar(scale)

      // Soft tip-over while withering, before the shrink.
      if (progress >= WITHER_START) {
        const wiltU = Math.min(1, (progress - WITHER_START) / (SHRINK_START - WITHER_START))
        const lean = wiltU * wiltU
        slot.group.rotation.x = lean * (0.22 + mulberry(slot.seed + 2) * 0.28)
        slot.group.rotation.z = (mulberry(slot.seed + 5) - 0.5) * lean * 0.55
      } else {
        slot.group.rotation.x = 0
        slot.group.rotation.z = 0
      }

      if (slot.age >= slot.lifeSpan) {
        const overBudget = slots.length > targetCount
        const winterCull =
          seasonIndex === 3 && mulberry(slot.seed + slot.gen * 3 + (ageYears | 0)) < 0.4
        if (overBudget || slot.retiring || winterCull) {
          removeSlot(slot)
          slots.splice(i, 1)
          i--
          continue
        }
        respawnSlot(slot)
        slot.retiring = false
      } else if (rebuildBudget > 0) {
        const want = `${slot.species}-${slot.gen}-${phaseKey(slot.kind, progress)}`
        if (want !== slot.displayedKey && !slot.pendingBuild) {
          slot.pendingBuild = true
        }
        if (slot.pendingBuild && rebuildSlot(slot, false)) rebuildBudget--
      }
    }
  }

  function dispose() {
    clearAll()
    scene.remove(root)
    scene.remove(rockRoot)
  }

  return { start, stop, update, dispose, root }
}
