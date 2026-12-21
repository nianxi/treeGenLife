import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Sky } from 'three/addons/objects/Sky.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { generateGroundMaps } from 'threejs-tree-gen'
import { createWeatherSystem } from './weather.js'
import { GraphicsUnavailableError } from './graphics.js'
import { createFallingLeaves } from './fallingLeaves.js'
import { createStarfield } from './stars.js'
import { createCompanions } from './companions.js'
import { createLake } from './lake.js'
import { createCloudField } from './clouds.js'

function makeSnowTexture() {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const base = ctx.createLinearGradient(0, 0, size, size)
  base.addColorStop(0, '#e8eef5')
  base.addColorStop(0.5, '#f4f7fb')
  base.addColorStop(1, '#dde6f0')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, size, size)
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.55})`
    ctx.beginPath()
    ctx.arc(Math.random() * size, Math.random() * size, 0.6 + Math.random() * 2.8, 0, Math.PI * 2)
    ctx.fill()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(6, 6)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

function hash2(x, z, seed) {
  let h = Math.imul(Math.floor(x * 19.1 + seed * 13), 374761393) ^ Math.imul(Math.floor(z * 23.7 + seed), 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

function valueNoise(x, z, seed) {
  const x0 = Math.floor(x)
  const z0 = Math.floor(z)
  const fx = x - x0
  const fz = z - z0
  const ux = fx * fx * (3 - 2 * fx)
  const uz = fz * fz * (3 - 2 * fz)
  const a = hash2(x0, z0, seed)
  const b = hash2(x0 + 1, z0, seed)
  const c = hash2(x0, z0 + 1, seed)
  const d = hash2(x0 + 1, z0 + 1, seed)
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz
}

function fbm(x, z, t, seed) {
  let sum = 0
  let amp = 1
  let freq = 1
  for (let o = 0; o < 5; o++) {
    sum += amp * (valueNoise(x * freq + t * 0.37, z * freq - t * 0.29, seed + o * 17) * 2 - 1)
    amp *= 0.5
    freq *= 2.05
  }
  return sum
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** Mutable so each new life can roll a different hillside. */
let terrainSeed = (Math.random() * 1e9) | 0
/** Optional lake basin carve: (x, z, baseHeight) => height */
let lakeCarve = null
/** Ground character: meadow (gentle) or alpine (ridged highland). */
let terrainStyle = 'meadow'
/** Soften alpine outer drop when a shoreline pond is present. */
let alpineLakeSoft = false

function setTerrainStyle(style) {
  terrainStyle = style === 'alpine' ? 'alpine' : 'meadow'
}

/** Raw undulation before the trunk seating pad. */
function terrainRaw(x, z, lifeProgress, seasonIndex, ageYears) {
  // Readable relief from the first frame; morph stays slow to avoid hitching.
  const t = lifeProgress * 1.4 + seasonIndex * 0.18 + ageYears * 0.001
  const r = Math.hypot(x, z)
  const edge = Math.max(0, 1 - r / 34)
  const radial = 0.5 + 0.5 * Math.min(1, r / 2.4)
  const s = terrainSeed
  const alpine = terrainStyle === 'alpine'

  if (alpine) {
    // Ridged highland: tree stands on a high terrace; land falls away into draws.
    const amp = 3.6 + lifeProgress * 0.7
    const ranges = fbm(x * 0.016, z * 0.016, t * 0.2, 5 + s) * amp * 1.55
    const spurs = fbm(x * 0.048, z * 0.048, t * 0.38, 19 + s) * amp * 0.85
    const crag = fbm(x * 0.2 + 4, z * 0.2 - 2, t * 0.75, 43 + s) * amp * 0.38
    // Soft summit under the trunk — keep the planting shelf clearly higher.
    const terrace = 3.4 * Math.pow(1 - smoothstep(0, 15, r), 1.4)
    // Outer bowl pulls distant ground down relative to the tree shelf.
    // With a lakeside pond, ease the drop so the shore berm can bank the water.
    const drop = alpineLakeSoft ? 1.15 : 2.6
    // Keep the bowl / slope outside the root pad so the flare isn't perched on a tilt.
    const bowlStart = alpineLakeSoft ? 6.8 : 5
    const bowl = -drop * smoothstep(bowlStart, 28, r)
    const slopeFade = smoothstep(alpineLakeSoft ? 5.2 : 6, 16, r)
    const slope = (z * 0.055 - x * 0.028) * slopeFade * (alpineLakeSoft ? 0.45 : 1)
    // Kill fine crags right under the trunk so the flare sits on solid ground.
    const nearPad = 1 - smoothstep(0.5, alpineLakeSoft ? 3.8 : 4.5, r)
    const detail =
      (ranges * (1 - nearPad * 0.55) + spurs * (1 - nearPad * 0.75) + crag * (1 - nearPad * 0.95)) *
      (0.55 + 0.45 * edge)
    return detail + terrace + bowl + slope
  }

  const amp = 0.62 + lifeProgress * 0.28
  const mounds = fbm(x * 0.052, z * 0.052, t * 0.35, 7 + s) * amp * 1.05
  const drift = fbm(x * 0.13, z * 0.13, t, 11 + s) * amp * 0.7
  const detail = fbm(x * 0.36 + 8, z * 0.36 - 3, t * 0.85, 29 + s) * amp * 0.32
  return (mounds + drift + detail) * radial * (0.55 + 0.45 * edge)
}

/** Height at world XZ — flat seating disk under the trunk so roots never float. */
function terrainHeight(x, z, lifeProgress, seasonIndex, ageYears) {
  const raw = terrainRaw(x, z, lifeProgress, seasonIndex, ageYears)
  const r = Math.hypot(x, z)
  const alpine = terrainStyle === 'alpine'
  let h = raw

  // Lake berm, but never under the root flare — shore raise was skewing the pad.
  if (lakeCarve) {
    const carved = lakeCarve(x, z, raw)
    // Stay inside nearGap (~4m on alpine ponds) so the seat doesn't fill the water.
    const protectInner = alpine && alpineLakeSoft ? 1.8 : alpine ? 1.6 : 1.1
    const protectOuter = alpine && alpineLakeSoft ? 3.6 : alpine ? 3.4 : 2.0
    const protect = 1 - smoothstep(protectInner, protectOuter, r)
    h = raw + (carved - raw) * (1 - protect)
  }

  // Flatten last so the flare always rests on a level shelf.
  const seatOrigin = terrainRaw(0, 0, lifeProgress, seasonIndex, ageYears)
  const seatInner = alpine ? (alpineLakeSoft ? 1.7 : 1.6) : 0.7
  const seatOuter = alpine ? (alpineLakeSoft ? 3.5 : 4.2) : 1.6
  const seat = 1 - smoothstep(seatInner, seatOuter, r)
  h = h + (seatOrigin - h) * seat
  return h
}

function buildTerrain(scene) {
  const maps = generateGroundMaps(
    {
      preset: 'meadow',
      soil: 'loam',
      seed: 734,
      size: 8,
      density: 140,
      dryness: 0.16,
      patchiness: 0.42,
      green: '#5f9a3d',
      tips: '#b7d45e',
      quality: 'balanced',
    },
    512,
  )
  for (const tex of Object.values(maps)) {
    if (tex.isTexture) {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(7, 7)
      tex.anisotropy = 8
    }
  }

  const RADIUS = 36
  // Floating island: near-vertical rock cliffs, then an inverted cone tip (ref: fantasy isle).
  // Top lip sits slightly under the turf so the grass overhangs and hides the seam.
  const SKIRT_SEGS = 120
  const SKIRT_RINGS = 5
  const ISLAND_DEPTH = 8.4
  // Profile: cliff → quick taper → single cone tip.
  const SKIRT_RADII = [
    RADIUS * 0.992,
    RADIUS * 0.96,
    RADIUS * 0.55,
    RADIUS * 0.18,
    RADIUS * 0.002,
  ]
  const SKIRT_DEPTH_T = [0, 0.26, 0.5, 0.78, 1]
  // Dense enough for a clean lake lip (vertex ~0.56m) without killing sculpt cost.
  const groundGeo = new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2, 128, 128)
  groundGeo.rotateX(-Math.PI / 2)
  const pos = groundGeo.attributes.position
  const baseXZ = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i)
    let z = pos.getZ(i)
    const r = Math.hypot(x, z)
    if (r > RADIUS) {
      x = (x / r) * RADIUS
      z = (z / r) * RADIUS
      pos.setX(i, x)
      pos.setZ(i, z)
    }
    baseXZ[i * 2] = x
    baseXZ[i * 2 + 1] = z
  }
  groundGeo.setAttribute('uv2', groundGeo.attributes.uv.clone())
  groundGeo.userData.baseXZ = baseXZ
  groundGeo.userData.radius = RADIUS

  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({
      map: maps.albedo,
      normalMap: maps.normal,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: maps.orm,
      aoMap: maps.orm,
      aoMapIntensity: 0.9,
      color: '#ffffff',
      roughness: 1,
      metalness: 0,
    }),
  )
  ground.receiveShadow = true
  ground.name = 'Soil'
  scene.add(ground)

  const skirtVertCount = SKIRT_SEGS * SKIRT_RINGS
  const skirtPos = new Float32Array(skirtVertCount * 3)
  const skirtIndex = []
  // Per-spoke depth & radius noise — jagged cliffs / stalactite tip.
  const spokeDepthMul = new Float32Array(SKIRT_SEGS)
  const spokeRadMul = new Float32Array(SKIRT_SEGS)

  function skirtVertIndex(seg, ring) {
    return seg * SKIRT_RINGS + ring
  }

  const skirtUv = new Float32Array(skirtVertCount * 2)

  for (let i = 0; i < SKIRT_SEGS; i++) {
    const a = (i / SKIRT_SEGS) * Math.PI * 2
    // Mild cliff scallops only — tip depth stays shared so it reads as one apex.
    spokeDepthMul[i] = 1
    spokeRadMul[i] =
      1 +
      Math.sin(a * 3.0) * 0.04 +
      Math.sin(a * 7.0 + 1.2) * 0.025 +
      Math.sin(a * 13.0) * 0.014
    const c = Math.cos(a)
    const s = Math.sin(a)
    for (let r = 0; r < SKIRT_RINGS; r++) {
      const vi = skirtVertIndex(i, r)
      const t = SKIRT_DEPTH_T[r]
      // Wobble mid rings; collapse the last ring onto the single tip.
      const radMul = r === 0 || r === SKIRT_RINGS - 1 ? 1 : spokeRadMul[i]
      const rad = r === SKIRT_RINGS - 1 ? 0 : SKIRT_RADII[r] * radMul
      const x = c * rad
      const z = s * rad
      skirtPos[vi * 3] = x
      skirtPos[vi * 3 + 1] = -ISLAND_DEPTH * t
      skirtPos[vi * 3 + 2] = z
      // Same world-XZ UV language as the turf so grass tiles match at the lip.
      skirtUv[vi * 2] = x / (RADIUS * 2) + 0.5
      skirtUv[vi * 2 + 1] = z / (RADIUS * 2) + 0.5
    }
    const ni = (i + 1) % SKIRT_SEGS
    for (let r = 0; r < SKIRT_RINGS - 1; r++) {
      const a0 = skirtVertIndex(i, r)
      const a1 = skirtVertIndex(ni, r)
      const b0 = skirtVertIndex(i, r + 1)
      const b1 = skirtVertIndex(ni, r + 1)
      skirtIndex.push(a0, a1, b0, a1, b1, b0)
    }
  }
  // Close the tip with a center vertex fan so the cone isn't hollow.
  const tipCenter = skirtVertCount
  const skirtPosFull = new Float32Array((skirtVertCount + 1) * 3)
  const skirtUvFull = new Float32Array((skirtVertCount + 1) * 2)
  skirtPosFull.set(skirtPos)
  skirtUvFull.set(skirtUv)
  skirtPosFull[tipCenter * 3] = 0
  skirtPosFull[tipCenter * 3 + 1] = -ISLAND_DEPTH
  skirtPosFull[tipCenter * 3 + 2] = 0
  skirtUvFull[tipCenter * 2] = 0.5
  skirtUvFull[tipCenter * 2 + 1] = 0.5
  for (let i = 0; i < SKIRT_SEGS; i++) {
    const ni = (i + 1) % SKIRT_SEGS
    const a0 = skirtVertIndex(i, SKIRT_RINGS - 1)
    const a1 = skirtVertIndex(ni, SKIRT_RINGS - 1)
    skirtIndex.push(a0, a1, tipCenter)
  }

  const skirtGeo = new THREE.BufferGeometry()
  skirtGeo.setAttribute('position', new THREE.BufferAttribute(skirtPosFull, 3))
  skirtGeo.setAttribute('uv', new THREE.BufferAttribute(skirtUvFull, 2))
  skirtGeo.setAttribute('uv2', new THREE.BufferAttribute(skirtUvFull.slice(), 2))
  skirtGeo.setIndex(skirtIndex)
  skirtGeo.computeVertexNormals()
  // Reuse the already-loaded meadow maps — no extra texture memory.
  const skirt = new THREE.Mesh(
    skirtGeo,
    new THREE.MeshStandardMaterial({
      map: maps.albedo,
      normalMap: maps.normal,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: maps.orm,
      aoMap: maps.orm,
      aoMapIntensity: 0.85,
      color: '#ffffff',
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  )
  skirt.receiveShadow = true
  skirt.castShadow = true
  skirt.name = 'SoilSkirt'
  scene.add(skirt)

  // Keep a tiny underside plug in case the tip fan is grazed by the camera.
  const bottom = new THREE.Mesh(
    new THREE.SphereGeometry(0.01, 4, 2),
    new THREE.MeshBasicMaterial({ visible: false }),
  )
  bottom.name = 'SoilBase'
  bottom.visible = false
  scene.add(bottom)

  const terrainTargetY = new Float32Array(ground.geometry.attributes.position.count)
  const skirtTargetYFull = new Float32Array(skirtVertCount + 1)
  let terrainMorphDirty = false
  let terrainNormalCooldown = 0

  function applySkirtHeights(getTopY, immediateWrite) {
    const attr = skirt.geometry.attributes.position
    let rimSum = 0
    const rimY = new Float32Array(SKIRT_SEGS)
    for (let i = 0; i < SKIRT_SEGS; i++) {
      const a = (i / SKIRT_SEGS) * Math.PI * 2
      rimY[i] = getTopY(a, i)
      rimSum += rimY[i]
    }
    // One shared apex under the island center — no multi-tip scallops.
    const tipY = rimSum / SKIRT_SEGS - ISLAND_DEPTH
    for (let i = 0; i < SKIRT_SEGS; i++) {
      const topY = rimY[i]
      for (let r = 0; r < SKIRT_RINGS; r++) {
        const vi = skirtVertIndex(i, r)
        const y =
          r === SKIRT_RINGS - 1 ? tipY : topY + (tipY - topY) * SKIRT_DEPTH_T[r]
        skirtTargetYFull[vi] = y
        if (immediateWrite) {
          attr.setY(vi, y)
          if (r === SKIRT_RINGS - 1) {
            attr.setX(vi, 0)
            attr.setZ(vi, 0)
          }
        }
      }
    }
    skirtTargetYFull[tipCenter] = tipY
    if (immediateWrite) {
      attr.setY(tipCenter, tipY)
      attr.setX(tipCenter, 0)
      attr.setZ(tipCenter, 0)
      attr.needsUpdate = true
      skirt.geometry.computeVertexNormals()
    }
  }

  function sculptSkirt(lifeProgress, seasonIndex, ageYears, immediate) {
    applySkirtHeights((a) => {
      // Sample just inside the turf rim so the lip follows real ground height.
      const x = Math.cos(a) * (RADIUS * 0.995)
      const z = Math.sin(a) * (RADIUS * 0.995)
      return terrainHeight(x, z, lifeProgress, seasonIndex, ageYears)
    }, immediate)
  }

  function sculptTerrain(lifeProgress = 0, seasonIndex = 0, ageYears = 1, immediate = false) {
    const xz = ground.geometry.userData.baseXZ
    const attr = ground.geometry.attributes.position
    for (let i = 0; i < attr.count; i++) {
      const x = xz[i * 2]
      const z = xz[i * 2 + 1]
      const y = terrainHeight(x, z, lifeProgress, seasonIndex, ageYears)
      terrainTargetY[i] = y
      if (immediate) attr.setY(i, y)
    }
    sculptSkirt(lifeProgress, seasonIndex, ageYears, immediate)
    if (immediate) {
      attr.needsUpdate = true
      ground.geometry.computeVertexNormals()
      terrainMorphDirty = false
    } else {
      terrainMorphDirty = true
    }
    return { lifeProgress, seasonIndex, ageYears }
  }

  /** Ease vertex heights toward the latest sculpt targets. */
  function tickTerrainMorph(dt = 1 / 60) {
    if (!terrainMorphDirty) return false
    const attr = ground.geometry.attributes.position
    // Snappy hillside follow — scrub / season jumps should land in a few frames.
    const k = 1 - Math.exp(-dt * 12)
    let maxDiff = 0
    for (let i = 0; i < attr.count; i++) {
      const y = attr.getY(i)
      const t = terrainTargetY[i]
      const n = y + (t - y) * k
      attr.setY(i, n)
      maxDiff = Math.max(maxDiff, Math.abs(t - n))
    }
    const skirtAttr = skirt.geometry.attributes.position
    for (let i = 0; i < skirtTargetYFull.length; i++) {
      const y = skirtAttr.getY(i)
      const t = skirtTargetYFull[i]
      const n = y + (t - y) * k
      skirtAttr.setY(i, n)
      maxDiff = Math.max(maxDiff, Math.abs(t - n))
    }
    attr.needsUpdate = true
    skirtAttr.needsUpdate = true
    terrainNormalCooldown -= dt
    if (terrainNormalCooldown <= 0 || maxDiff < 0.01) {
      ground.geometry.computeVertexNormals()
      skirt.geometry.computeVertexNormals()
      terrainNormalCooldown = 0.06
    }
    if (maxDiff < 0.002) terrainMorphDirty = false
    return true
  }

  function reshuffle(seed = (Math.random() * 1e9) | 0) {
    terrainSeed = seed | 0
    sculptTerrain(0, 0, 1, true)
  }

  reshuffle(terrainSeed)

  return {
    ground,
    skirt,
    bottom,
    maps,
    sculptTerrain,
    terrainHeight,
    reshuffle,
    tickTerrainMorph,
    terrainTargetY,
  }
}

export function createWorld(canvas, graphics = null) {
  const gfx = graphics?.settings || {
    tier: 'high',
    pixelRatioCap: 1.25,
    antialias: true,
    powerPreference: 'high-performance',
    shadows: true,
    shadowMapSize: 512,
    bloom: true,
    rainCount: 1100,
    snowCount: 1600,
    mistCount: 220,
    dustCount: 280,
    bugCount: 160,
  }

  let renderer
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !!gfx.antialias,
      alpha: false,
      powerPreference: gfx.powerPreference || 'default',
      failIfMajorPerformanceCaveat: false,
    })
  } catch (err) {
    throw new GraphicsUnavailableError(`WebGL 渲染器创建失败：${err?.message || err}`)
  }

  if (!renderer.getContext()) {
    throw new GraphicsUnavailableError('WebGL 上下文不可用')
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, gfx.pixelRatioCap ?? 1.25))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = !!gfx.shadows
  // Basic is far cheaper while orbiting; PCF was a big drag hitch on dense spruce.
  renderer.shadowMap.type = THREE.BasicShadowMap
  renderer.shadowMap.autoUpdate = !!gfx.shadows
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.88
  renderer.setClearColor('#5a97c8')

  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#5a97c8')
  scene.fog = new THREE.Fog('#9ebfdc', 38, 120)

  // Far plane must clear the sky dome — 400 was clipping the blue sphere into a disc.
  // Slightly wider FOV + low start pose → more sky, seedling-scale intimacy.
  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 2500)
  camera.position.set(4.6, 1.15, 6.2)

  // Bloom for Christmas fairy lights — skipped entirely on low / software GPU.
  let composer = null
  let bloomPass = null
  let bloomAmount = 0
  if (gfx.bloom) {
    composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.7,
      0.45,
      0.82,
    )
    bloomPass.enabled = false
    composer.addPass(bloomPass)
    composer.addPass(new OutputPass())
  }

  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.maxPolarAngle = Math.PI * 0.49
  controls.minDistance = 2
  controls.maxDistance = 48
  controls.target.set(0, 0.85, 0)
  // Middle-drag pans like right-drag (default middle was dolly/zoom).
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.PAN,
  }
  // Block browser auto-scroll on middle-click so OrbitControls can pan.
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1) e.preventDefault()
  })
  canvas.addEventListener('auxclick', (e) => e.preventDefault())

  // While dragging the view, freeze shadow re-bakes — biggest orbit hitch vs Studio.
  let orbiting = false
  let shadowResume = 0
  let viewBusyUntil = 0
  let contextLost = false
  controls.addEventListener('start', () => {
    orbiting = true
    if (gfx.shadows) renderer.shadowMap.autoUpdate = false
  })
  controls.addEventListener('end', () => {
    orbiting = false
    // Keep swaps off the first coasting frames after release.
    viewBusyUntil = performance.now() + 240
    if (gfx.shadows) shadowResume = 2
  })

  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault()
      contextLost = true
    },
    false,
  )
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      // Full scene rebuild is safer than partial GL state repair.
      contextLost = false
      window.location.reload()
    },
    false,
  )

  const sky = new Sky()
  sky.scale.setScalar(900)
  sky.material.fog = false
  scene.add(sky)
  const skyUniforms = sky.material.uniforms
  skyUniforms.turbidity.value = 3
  skyUniforms.rayleigh.value = 2.4
  skyUniforms.mieCoefficient.value = 0.004
  skyUniforms.mieDirectionalG.value = 0.72

  const DAY_DOME_R = 800

  /**
   * Midday blue dome — Three.js Sky blows to chalk white at high sun, so
   * clear daylight uses this gradient instead of the atmospheric shader.
   */
  function makeDayDome() {
    const geo = new THREE.SphereGeometry(DAY_DOME_R, 48, 24)
    const pos = geo.attributes.position
    const cols = new Float32Array(pos.count * 3)
    const zenith = new THREE.Color('#3a7eb5')
    const horizon = new THREE.Color('#9ec6e6')
    const tmp = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / DAY_DOME_R
      const u = Math.max(0, Math.min(1, ny * 0.55 + 0.45))
      tmp.copy(horizon).lerp(zenith, Math.pow(u, 1.15))
      cols[i * 3] = tmp.r
      cols[i * 3 + 1] = tmp.g
      cols[i * 3 + 2] = tmp.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      transparent: true,
      opacity: 0,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = 'DayDome'
    mesh.renderOrder = -20
    mesh.frustumCulled = false
    return mesh
  }

  const dayDome = makeDayDome()
  dayDome.visible = false
  scene.add(dayDome)
  const dayDomeZenith = new THREE.Color('#3a7eb5')
  const dayDomeHorizon = new THREE.Color('#9ec6e6')

  function tintDayDome(zenithHex, horizonHex) {
    dayDomeZenith.set(zenithHex)
    dayDomeHorizon.set(horizonHex)
    const pos = dayDome.geometry.attributes.position
    const col = dayDome.geometry.attributes.color
    const tmp = new THREE.Color()
    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / DAY_DOME_R
      const u = Math.max(0, Math.min(1, ny * 0.55 + 0.45))
      tmp.copy(dayDomeHorizon).lerp(dayDomeZenith, Math.pow(u, 1.15))
      col.setXYZ(i, tmp.r, tmp.g, tmp.b)
    }
    col.needsUpdate = true
  }

  const sunDir = new THREE.Vector3()
  // Match TreeGen Studio mesh lights: key + sky/bounce hemi + cool rim.
  const hemi = new THREE.HemisphereLight(0xe1efff, 0xffdeb0, 1.88)
  scene.add(hemi)

  const sun = new THREE.DirectionalLight(0xfff0d7, 3.55)
  sun.castShadow = !!gfx.shadows
  const shadowRes = gfx.shadowMapSize || 512
  sun.shadow.mapSize.set(shadowRes, shadowRes)
  // Cover trunk + shoreline pond (±16 was clipping shadows mid-lake).
  sun.shadow.camera.near = 2
  sun.shadow.camera.far = 90
  sun.shadow.camera.left = -30
  sun.shadow.camera.right = 30
  sun.shadow.camera.top = 30
  sun.shadow.camera.bottom = -30
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.028
  scene.add(sun)
  scene.add(sun.target)

  const rim = new THREE.DirectionalLight(0xc5e2ff, 1.05)
  scene.add(rim)

  const {
    ground,
    skirt: soilSkirt,
    bottom: soilBottom,
    maps: groundMaps,
    sculptTerrain,
    terrainHeight,
    reshuffle: reshuffleTerrain,
    tickTerrainMorph,
  } = buildTerrain(scene)

  const snowMap = makeSnowTexture()
  const snowGeo = ground.geometry.clone()
  const snowCover = new THREE.Mesh(
    snowGeo,
    new THREE.MeshStandardMaterial({
      map: snowMap,
      color: '#e8eef4',
      roughness: 0.97,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  )
  // Sit flush — a floating translucent sheet read as a puddle / ice gloss.
  snowCover.position.y = 0.012
  snowCover.receiveShadow = true
  scene.add(snowCover)

  function syncSnowMesh() {
    snowCover.geometry.attributes.position.array.set(ground.geometry.attributes.position.array)
    snowCover.geometry.attributes.position.needsUpdate = true
    snowCover.geometry.computeVertexNormals()
  }
  syncSnowMesh()

  const plantRoot = new THREE.Group()
  scene.add(plantRoot)

  const lake = createLake(scene, { isViewBusy: () => orbiting || performance.now() < viewBusyUntil })
  lakeCarve = (x, z, baseH) => lake.carveHeight(x, z, baseH)

  const weather = createWeatherSystem(scene, gfx)
  const fallingLeaves = createFallingLeaves(scene)
  const stars = createStarfield(scene)
  const clouds = createCloudField(scene)
  const companions = createCompanions(scene, {
    terrainHeight,
    getLakeBasin: () => lake.getBasin(),
    isViewBusy: () => orbiting || performance.now() < viewBusyUntil,
  })

  // Bake Sky + day dome into a PMREM so the lake mirrors sky blue.
  const pmrem = new THREE.PMREMGenerator(renderer)
  const skyEnvScene = new THREE.Scene()
  let lakeEnvRT = null
  let lakeEnvAge = 999
  const _lakeSkyCol = new THREE.Color('#5aa8d8')

  function bakeLakeSkyEnv(force = false) {
    lakeEnvAge += 1
    if (!force && lakeEnvRT && lakeEnvAge < 50) return
    lakeEnvAge = 0
    const skyParent = sky.parent
    const domeParent = dayDome.parent
    const skyVis = sky.visible
    const domeVis = dayDome.visible
    const domeOp = dayDome.material.opacity
    skyEnvScene.add(sky)
    sky.visible = true
    if (domeOp > 0.12) {
      skyEnvScene.add(dayDome)
      dayDome.visible = true
      dayDome.material.opacity = Math.max(domeOp, 0.88)
    }
    const prev = lakeEnvRT
    lakeEnvRT = pmrem.fromScene(skyEnvScene, 0.04, 0.1, 1000)
    if (skyParent) skyParent.add(sky)
    else scene.add(sky)
    sky.visible = skyVis
    if (domeParent) domeParent.add(dayDome)
    else scene.add(dayDome)
    dayDome.visible = domeVis
    dayDome.material.opacity = domeOp
    if (prev) prev.dispose()
    lake.setSkyReflection({
      envMap: lakeEnvRT.texture,
      skyColor: _lakeSkyCol,
      intensity: 1.45,
    })
  }

  function setRiparianLake(enabled, seed = 1, season = 1) {
    if (!enabled) {
      alpineLakeSoft = false
      lake.setActive(false)
      sun.target.position.set(0, 2.5, 0)
      sun.target.updateMatrixWorld()
      sculptTerrain(terrainLife, terrainSeason, terrainAge, true)
      syncSnowMesh()
      terrainNeedsSettle = true
      return null
    }
    // Soften alpine outer drop before sampling banks / carving the berm.
    alpineLakeSoft = terrainStyle === 'alpine'
    // Sample bank height without the previous basin, then activate & resculpt.
    lake.setActive(false)
    const sample = (x, z) => {
      const prev = lakeCarve
      lakeCarve = null
      const h = terrainHeight(x, z, terrainLife, terrainSeason, terrainAge)
      lakeCarve = prev
      return h
    }
    lake.applySeasonLook(season)
    const basin = lake.setActive(true, seed, sample, { compact: alpineLakeSoft })
    // Bias the shadow volume toward the pond so cast shadows aren't clipped mid-water.
    if (basin) {
      sun.target.position.set(basin.cx * 0.35, 2.5, basin.cz * 0.35)
      sun.target.updateMatrixWorld()
    }
    sculptTerrain(terrainLife, terrainSeason, terrainAge, true)
    syncSnowMesh()
    bakeLakeSkyEnv(true)
    // Opening / reshuffle will settle again with the real boot life params.
    terrainNeedsSettle = true
    return basin
  }

  let seasonTarget = null
  let seasonShown = null
  let lastWeatherId = null
  let leafTree = null
  let terrainLife = 0
  let terrainSeason = 0
  let terrainAge = 1
  let lastDomeSeason = -1
  let shownSnowCover = 0

  function setSky(skyElevationDeg, lightElevationDeg, azimuthDeg) {
    const theta = THREE.MathUtils.degToRad(azimuthDeg)
    const skyPhi = THREE.MathUtils.degToRad(90 - skyElevationDeg)
    sunDir.setFromSphericalCoords(1, skyPhi, theta)
    skyUniforms.sunPosition.value.copy(sunDir)
    // Studio keeps the key above the horizon so bark/leaf form always reads.
    const lightElev = Math.max(12, lightElevationDeg ?? skyElevationDeg)
    const lightPhi = THREE.MathUtils.degToRad(90 - lightElev)
    sun.position.setFromSphericalCoords(40, lightPhi, theta)
    // When a pond is out, aim the shadow volume at trunk + near shore (not just 0,0).
    const basin = lake.getBasin?.()
    if (lake.isActive?.() && basin) {
      sun.target.position.set(basin.cx * 0.35, 2.5, basin.cz * 0.35)
    } else {
      sun.target.position.set(0, 2.5, 0)
    }
    sun.target.updateMatrixWorld()
  }

  // Scratch colors — paintSeason runs every frame; avoid new THREE.Color GC stalls.
  const _fogCol = new THREE.Color()
  const _bgCol = new THREE.Color()
  const _tmpA = new THREE.Color()
  const _tmpB = new THREE.Color()
  const _tint = new THREE.Color()
  const _bounceCol = new THREE.Color()

  function paintSeason(visual) {
    const night = visual.night ?? 0
    const bounce = visual.bounce ?? 0.86
    const rimPower = visual.rimPower ?? 1.05
    // Continuous sky blends — no hard swaps between dayDome / Sky / storm.
    const rain = visual.weather?.rain ?? 0
    const mist = visual.weather?.mist ?? 0
    const stormAmt = visual.weather?.storm ?? 0
    const elev = visual.elevation ?? 40
    const noonHot = Math.max(0, Math.min(1, (elev - 26) / 20))
    // Only real storms go ash-gray. Spring/summer showers stay cool blue.
    const stormW =
      THREE.MathUtils.smoothstep(stormAmt, 0.12, 0.55) *
      (1 - THREE.MathUtils.smoothstep(night, 0.45, 0.9))
    const rainW =
      (1 - stormW) *
      THREE.MathUtils.smoothstep(rain, 0.18, 0.75) *
      (1 - THREE.MathUtils.smoothstep(night, 0.5, 0.95))
    const mistW =
      (1 - stormW) *
      THREE.MathUtils.smoothstep(mist, 0.22, 0.7) *
      (1 - THREE.MathUtils.smoothstep(night, 0.4, 0.9))
    const overcast = Math.max(stormW, rainW * 0.65, mistW * 0.45)
    // High sun → blue dome; dawn/dusk (low elev or rising night) → procedural Sky.
    const domeW =
      (1 - stormW) *
      (1 - rainW * 0.4) *
      (1 - THREE.MathUtils.smoothstep(night, 0.02, 0.32)) *
      THREE.MathUtils.smoothstep(elev, 14, 32)
    const season = visual.seasonIndex ?? 1
    if (season !== lastDomeSeason) {
      lastDomeSeason = season
      if (season === 2) tintDayDome('#4a7aa8', '#d4b896')
      else if (season === 0) tintDayDome('#3f86c0', '#b5d6f0')
      else if (season === 3) tintDayDome('#4a6a88', '#9aaebc')
      else tintDayDome('#3480bc', '#9ec8ea')
    }

    dayDome.material.opacity = domeW
    dayDome.visible = domeW > 0.01
    // Procedural Sky stays under the dome; fades only into full storm.
    sky.visible = stormW < 0.97 && night < 0.98
    skyUniforms.turbidity.value = THREE.MathUtils.lerp(
      Math.min(2.0, visual.skyTurbidity ?? 1.6),
      1.15,
      stormW,
    )
    skyUniforms.rayleigh.value = THREE.MathUtils.lerp(
      Math.max(1.6, Math.min(2.5, visual.skyRayleigh ?? 2.1)),
      0.35,
      stormW,
    )
    skyUniforms.mieCoefficient.value = Math.min(0.0025, visual.skyMie ?? 0.003)
    skyUniforms.mieDirectionalG.value = 0.65
    // Soften midday chalk: while dome covers, park Sky sun a bit lower.
    const skyElev = THREE.MathUtils.lerp(
      Math.min(elev, 36),
      -14,
      Math.max(stormW, THREE.MathUtils.smoothstep(night, 0.55, 1)),
    )
    const skyElevDay = THREE.MathUtils.lerp(skyElev, Math.min(elev, 28), domeW * (1 - stormW))
    setSky(skyElevDay, visual.lightElevation ?? Math.max(12, elev), visual.azimuth)

    _fogCol.set(visual.fog || '#9ebfdc')
    _fogCol.lerp(_tmpA.set('#7aafd4'), (1 - overcast) * (1 - night) * 0.28)
    _fogCol.lerp(_tmpA.set('#6e96b4'), rainW * 0.4)
    _fogCol.lerp(_tmpA.set('#8aacbf'), mistW * 0.32)
    _fogCol.lerp(_tmpA.set('#3a424a'), stormW * 0.7)
    _fogCol.lerp(_tmpA.set('#0c121c'), THREE.MathUtils.smoothstep(night, 0.25, 1) * 0.75)
    scene.fog.color.copy(_fogCol)

    _bgCol.set('#5a9fd0')
    _bgCol.lerp(_tmpA.set('#4a78a0'), rainW * 0.5)
    _bgCol.lerp(_tmpA.set('#2a3038'), stormW)
    _bgCol.lerp(_tmpA.set('#070b12'), THREE.MathUtils.smoothstep(night, 0.2, 1))
    scene.background.copy(_bgCol)
    scene.fog.near = Math.max(18, visual.fogNear)
    scene.fog.far = Math.max(scene.fog.near + 30, visual.fogFar)
    const bolt = weather.getFlash?.() ?? 0
    renderer.toneMappingExposure = Math.min(
      1.35,
      Math.max(
        0.58,
        (visual.exposure ?? 0.9) *
          (1 - noonHot * 0.06) *
          (1 - stormW * 0.2) *
          (1 - rainW * 0.06) *
          (1 - night * 0.12) +
          bolt * 0.85,
      ),
    )
    if (bolt > 0.15) {
      scene.background.lerp(_tmpA.set('#d8e4f8'), Math.min(0.55, bolt * 0.45))
      scene.fog.color.lerp(_tmpA.set('#c8d6ea'), Math.min(0.4, bolt * 0.35))
    }

    clouds.setSky(visual.night ?? 0, Math.max(overcast, stormW))

    // Lake mirrors current sky / horizon blue (not the muddy bank).
    _lakeSkyCol.copy(dayDomeZenith).lerp(dayDomeHorizon, 0.35)
    _lakeSkyCol.lerp(_tmpA.set('#5aa8d8'), 0.25)
    _lakeSkyCol.lerp(_bgCol, 0.35)
    _lakeSkyCol.lerp(_tmpA.set('#1a2430'), THREE.MathUtils.smoothstep(night, 0.25, 1) * 0.7)
    _lakeSkyCol.lerp(_tmpA.set('#6a727c'), stormW * 0.55)
    lake.setSkyReflection({
      skyColor: _lakeSkyCol,
      intensity: 1.45 * (1 - stormW * 0.35) * (1 - night * 0.45),
    })
    if (lake.isActive()) bakeLakeSkyEnv(false)

    // Studio update(): sun + hemi(sky, ground*bounce) + opposite rim.
    sun.color.set(visual.sunColor)
    sun.intensity = visual.sunIntensity * (1 - stormW * 0.55) * (1 - rainW * 0.18)
    hemi.color.set(visual.hemiSky || '#e1efff').lerp(_tmpA.set('#6a727c'), stormW)
    hemi.intensity = visual.hemiIntensity * (1 - stormW * 0.25)
    // Keep ground bounce on warm soil — green lawn fill makes bark look mossy.
    _bounceCol.set(visual.hemiGround || '#c4a882')
    _bounceCol.lerp(_tmpA.set('#c4a882'), 0.5)
    hemi.groundColor.copy(_bounceCol).multiplyScalar(bounce * 0.82)

    rim.color.set(visual.rimColor || '#c5e2ff').lerp(_tmpA.set('#8a929a'), stormW)
    rim.intensity = rimPower * (1 - stormW * 0.45)
    // Opposite cool edge light — same offset Studio uses (angle + 154°).
    const rimAngle = THREE.MathUtils.degToRad((visual.azimuth ?? 160) + 154)
    rim.position.setFromSphericalCoords(1, Math.PI * 0.39, rimAngle)

    stars.setNight(Math.min(1, night * 1.15))

    // Snowpack eases in/out — leaving winter melts over a couple seconds, not a pop.
    const snowTarget = visual.snowCover ?? 0
    const snowK = snowTarget >= shownSnowCover ? 0.045 : 0.028
    shownSnowCover += (snowTarget - shownSnowCover) * snowK
    if (Math.abs(snowTarget - shownSnowCover) < 0.002) shownSnowCover = snowTarget
    const snow = shownSnowCover
    // Dormant soil only from real cover — seasonIndex alone no longer paints the lawn white.
    const wintry = snow * (visual.seasonIndex === 3 ? 1 : 0.85)
    const mossAmt = Math.max(visual.weather?.moss ?? 0, weather.getMoss?.() ?? 0)
    const droughtAmt = visual.weather?.drought ?? 0
    if (wintry > 0.04) {
      // Dry dormant taupe first, then darker under real cover — matte, not wet.
      _tint.set('#6a5f52')
      _tint.lerp(_tmpA.set('#3a3d44'), Math.min(1, wintry * 1.05))
      _tint.lerp(_tmpB.set('#2a2d33'), Math.min(1, Math.max(0, snow - 0.35) * 1.2))
    } else if (droughtAmt > 0.25) {
      _tint.set(visual.ground || '#a88858')
      _tint.lerp(_tmpA.set('#c4a060'), Math.min(1, droughtAmt))
    } else if (mossAmt > 0.2) {
      _tint.set('#e8f0dc')
      _tint.lerp(_tmpA.set('#3f6b45'), 0.35 + mossAmt * 0.45)
    } else if (visual.seasonIndex === 2) {
      _tint.set(visual.ground || '#7a6238')
      _tint.lerp(_tmpA.set('#f0e2c4'), 0.55)
    } else if (visual.seasonIndex === 0) {
      _tint.set('#eef6e4')
    } else {
      _tint.set('#f2f7ea')
    }
    if (night > 0.35) _tint.multiplyScalar(1 - night * 0.18)
    ground.material.color.copy(_tint)
    soilSkirt.material.color.copy(_tint)
    // Flatten meadow normals in winter so the albedo doesn't sparkle like water.
    const nFlat = Math.min(1, wintry * 1.4)
    ground.material.normalScale.set(1.45 * (1 - nFlat * 0.85), 1.45 * (1 - nFlat * 0.85))
    soilSkirt.material.normalScale.set(1.2 * (1 - nFlat * 0.85), 1.2 * (1 - nFlat * 0.85))
    ground.material.roughness = 0.92 + nFlat * 0.08
    soilSkirt.material.roughness = ground.material.roughness

    // Need meaningful cover before the blanket reads — light flurries stay patchy.
    const snowOpacity =
      snow < 0.14 ? 0 : Math.min(1, Math.pow((snow - 0.14) / 0.72, 1.2))
    snowCover.material.opacity = snowOpacity
    snowCover.material.roughness = 0.97
    snowCover.material.metalness = 0
    snowCover.material.depthWrite = snowOpacity > 0.7
    snowCover.visible = snowOpacity > 0.04
    lake.setSnowCover?.(snow)

    // Always push weather targets — id-only updates missed winter snow after blends.
    if (visual.weather) {
      lastWeatherId = visual.weather.id
      weather.apply(visual.weather)
    }
    fallingLeaves.apply(visual.leafFall || 0, leafTree)
  }

  let plantSeatY = 0
  let plantSeatInited = false
  /** After reshuffle / lake bake, snap once — never ease from the previous hillside. */
  let terrainNeedsSettle = true

  /**
   * Bake the hillside immediately for the current life/season (no morph).
   * Call after reshuffle + optional lake so opening never "breathes" the lawn.
   */
  function settleTerrain(lifeProgress = 0, seasonIndex = 0, ageYears = 1) {
    terrainLife = lifeProgress
    terrainSeason = seasonIndex | 0
    terrainAge = ageYears
    sculptTerrain(lifeProgress, seasonIndex, ageYears, true)
    syncSnowMesh()
    // Sink a little into the pad so flares don't hover on steep alpine shelves.
    const bury = terrainStyle === 'alpine' ? 0.22 : 0.08
    plantSeatY = terrainHeight(0, 0, lifeProgress, seasonIndex, ageYears) - bury
    plantSeatInited = true
    plantRoot.position.y = plantSeatY
    terrainNeedsSettle = false
  }

  function updateTerrain(lifeProgress, seasonIndex, ageYears, immediate = false) {
    if (terrainNeedsSettle || immediate) {
      settleTerrain(lifeProgress, seasonIndex, ageYears)
      return
    }

    const bury = terrainStyle === 'alpine' ? 0.22 : 0.08
    const seatY = terrainHeight(0, 0, lifeProgress, seasonIndex, ageYears) - bury
    if (!plantSeatInited) {
      plantSeatY = seatY
      plantSeatInited = true
    }
    // Soft-follow so the trunk does not pop when the hillside morphs.
    plantSeatY += (seatY - plantSeatY) * 0.4
    plantRoot.position.y = plantSeatY

    // Retarget sparsely — actual mesh eases in tickTerrain.
    if (
      Math.abs(lifeProgress - terrainLife) < 0.012 &&
      seasonIndex === terrainSeason &&
      Math.abs(ageYears - terrainAge) < 2
    ) {
      return
    }
    terrainLife = lifeProgress
    terrainSeason = seasonIndex
    terrainAge = ageYears
    sculptTerrain(lifeProgress, seasonIndex, ageYears, false)
  }

  function tickTerrain(dt) {
    if (terrainNeedsSettle) return
    const moved = tickTerrainMorph(dt)
    if (moved && snowCover.visible) syncSnowMesh()
  }

  function snapTerrainSeat() {
    plantSeatInited = false
  }

  /** Queue a season look; actual paint eases in via tickSeason. */
  function applySeason(visual, immediate = false) {
    seasonTarget = visual
    if (immediate || !seasonShown) {
      seasonShown = { ...visual }
      lastWeatherId = null
      paintSeason(seasonShown)
    }
  }

  function tickSeason(dt) {
    if (!seasonTarget) return seasonShown
    if (!seasonShown) {
      seasonShown = { ...seasonTarget }
      paintSeason(seasonShown)
      return seasonShown
    }

    const k = 1 - Math.exp(-dt * 2.4)
    const numKeys = [
      'skyTurbidity',
      'skyRayleigh',
      'skyMie',
      'elevation',
      'lightElevation',
      'sunIntensity',
      'hemiIntensity',
      'bounce',
      'rimPower',
      'fogNear',
      'fogFar',
      'exposure',
      'autumn',
      'wind',
      'snowCover',
      'night',
      'leafFall',
    ]
    for (const key of numKeys) {
      seasonShown[key] = THREE.MathUtils.lerp(seasonShown[key] ?? 0, seasonTarget[key] ?? 0, k)
    }
    // Azimuth must not lerp across the night→dawn wrap (270°→90°): that
    // short-path ease looked like a shadow whipping a hard U-turn.
    const fromAz = seasonShown.azimuth ?? seasonTarget.azimuth ?? 180
    const toAz = seasonTarget.azimuth ?? fromAz
    const azDelta = Math.abs(toAz - fromAz)
    if (azDelta > 90 || (seasonTarget.night ?? 0) > 0.55 || (seasonShown.night ?? 0) > 0.55) {
      seasonShown.azimuth = toAz
    } else {
      seasonShown.azimuth = THREE.MathUtils.lerp(fromAz, toAz, k)
    }
    for (const key of ['ground', 'sunColor', 'hemiSky', 'hemiGround', 'rimColor', 'fog', 'autumnColour']) {
      if (seasonTarget[key] == null) continue
      _tmpA.set(seasonShown[key] ?? seasonTarget[key])
      _tmpA.lerp(_tmpB.set(seasonTarget[key]), k)
      seasonShown[key] = `#${_tmpA.getHexString()}`
    }
    seasonShown.seasonIndex = seasonTarget.seasonIndex
    seasonShown.seasonName = seasonTarget.seasonName
    seasonShown.weather = seasonTarget.weather
    seasonShown.dayOfYear = seasonTarget.dayOfYear
    seasonShown.dayLabel = seasonTarget.dayLabel
    seasonShown.dayPhase = seasonTarget.dayPhase
    paintSeason(seasonShown)
    return seasonShown
  }

  function setLeafSource(tree) {
    leafTree = tree
  }

  function tickEffects(dt, wind, elapsed = 0, lifeContext = null) {
    // Storm damage adds gusts on top of seasonal wind.
    const stormBoost = (seasonShown?.weather?.storm ?? 0) * 0.85
    const air = wind + stormBoost
    weather.update(dt, air)
    fallingLeaves.update(dt, air)
    clouds.update(dt, air)
    if (lifeContext) {
      const season = lifeContext.seasonIndex ?? 1
      lake.update(dt, lifeContext.lifeProgress ?? 0.2, season)
      companions.update(
        lifeContext.dt ?? dt,
        lifeContext.speed ?? 1,
        lifeContext.lifeProgress ?? 0.2,
        season,
        lifeContext.ageYears ?? 10,
      )
    }
  }

  function isOrbiting() {
    return orbiting
  }

  function isViewBusy() {
    return orbiting || performance.now() < viewBusyUntil
  }

  function tickShadows() {
    if (!gfx.shadows || orbiting) return
    if (shadowResume > 0) {
      renderer.shadowMap.autoUpdate = true
      renderer.shadowMap.needsUpdate = true
      shadowResume -= 1
      if (shadowResume <= 0) renderer.shadowMap.autoUpdate = true
    }
  }

  /**
   * Opening shot framed so a mid-life (壮年) tree of `referenceMeters` just
   * fills the viewport. Seedling starts small in that frame; growth rises into it.
   */
  function frameOpening(referenceMeters = 10) {
    const height = Math.max(5, Math.min(referenceMeters || 10, 16))
    const seat = plantRoot.position.y
    const vFov = THREE.MathUtils.degToRad(camera.fov)
    // Vertical fit with a slim margin — "刚好看全" mid-life stature.
    const fit = (height * 1.1) / (2 * Math.tan(vFov * 0.5))
    const distance = Math.min(Math.max(fit, 7), controls.maxDistance * 0.9)
    const targetY = seat + height * 0.42
    const camY = seat + height * 0.4
    controls.target.set(0, targetY, 0)
    camera.position.set(distance * 0.7, camY, distance)
    controls.update()
  }

  /**
   * Frame for a finished adult so growth stays viewable after the user zooms out.
   * Distance is clamped under maxDistance so the whole canopy fits.
   */
  function frameForHeight(heightMeters) {
    const height = Math.max(4, Math.min(heightMeters, 18))
    const seat = plantRoot.position.y
    const vFov = THREE.MathUtils.degToRad(camera.fov)
    const fit = (height * 1.12) / (2 * Math.tan(vFov * 0.5))
    const distance = Math.min(Math.max(fit, 8), controls.maxDistance * 0.9)
    controls.target.set(0, seat + height * 0.4, 0)
    camera.position.set(distance * 0.7, seat + height * 0.42, distance)
    controls.update()
  }

  function frameTree(object3d) {
    if (!object3d) return
    const box = new THREE.Box3().setFromObject(object3d)
    const size = box.getSize(new THREE.Vector3())
    frameForHeight(Math.max(size.y, 1.2))
  }

  function onResize() {
    const w = window.innerWidth
    const h = window.innerHeight
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    if (composer && bloomPass) {
      composer.setSize(w, h)
      bloomPass.resolution.set(w, h)
    }
  }

  /**
   * Christmas bulb bloom only. Keep threshold high so sunlit / fill-lit foliage
   * never enters the bloom buffer (that was washing the whole tree white).
   * No-op when the GPU tier disabled the composer.
   */
  function setBloom(amount = 0) {
    bloomAmount = Math.max(0, Math.min(1, amount))
    if (!bloomPass || !gfx.bloom) return
    bloomPass.enabled = bloomAmount > 0.04
    // Glow sprites carry most of the halo; bloom only kisses the hot cores.
    bloomPass.strength = 0.18 + bloomAmount * 0.32
    bloomPass.radius = 0.32 + bloomAmount * 0.14
    bloomPass.threshold = 0.9
  }

  function render() {
    if (contextLost) return
    if (bloomPass?.enabled && composer) composer.render()
    else renderer.render(scene, camera)
  }

  window.addEventListener('resize', onResize)
  setSky(42, 42, 160)
  dayDome.visible = true
  tintDayDome('#3480bc', '#9ec8ea')

  return {
    renderer,
    scene,
    camera,
    controls,
    sun,
    hemi,
    ground,
    plantRoot,
    weather,
    companions,
    lake,
    setRiparianLake,
    setTerrainStyle,
    graphics: graphics || { tier: gfx.tier, settings: gfx },
    isContextLost: () => contextLost,
    reshuffleTerrain: (seed) => {
      reshuffleTerrain(seed)
      terrainLife = 0
      terrainSeason = 0
      terrainAge = 1
      snapTerrainSeat()
      terrainNeedsSettle = true
    },
    settleTerrain,
    applySeason,
    tickSeason,
    tickEffects,
    tickTerrain,
    updateTerrain,
    setLeafSource,
    frameOpening,
    frameForHeight,
    frameTree,
    setBloom,
    render,
    isOrbiting,
    isViewBusy,
    tickShadows,
    dispose() {
      window.removeEventListener('resize', onResize)
      controls.dispose()
      weather.dispose()
      fallingLeaves.dispose()
      companions.dispose()
      lake.dispose()
      lakeCarve = null
      if (lakeEnvRT) lakeEnvRT.dispose()
      lakeEnvRT = null
      pmrem.dispose()
      clouds.dispose()
      stars.dispose()
      for (const tex of Object.values(groundMaps)) tex.dispose?.()
      ground.geometry.dispose()
      ground.material.dispose()
      soilSkirt.geometry.dispose()
      soilSkirt.material.dispose()
      soilBottom.geometry.dispose()
      soilBottom.material.dispose()
      snowMap.dispose()
      composer?.dispose?.()
      renderer.dispose()
    },
  }
}
