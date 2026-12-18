import * as THREE from 'three'
import { getLeafTransforms } from 'threejs-tree-gen'

const AUTUMN_COLORS = [0xc43e16, 0xd4760a, 0xe8b82e, 0xa65d2a, 0x8b4513, 0xdaa520]

function leafTexture() {
  const size = 64
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, size, size)
  ctx.translate(32, 32)
  ctx.beginPath()
  ctx.moveTo(0, -26)
  ctx.bezierCurveTo(18, -10, 20, 12, 0, 26)
  ctx.bezierCurveTo(-20, 12, -18, -10, 0, -26)
  ctx.closePath()
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, -22)
  ctx.lineTo(0, 22)
  ctx.stroke()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * Autumn litter that only sheds from real TreeGen leaf attachments
 * (getLeafTransforms) — never from empty air around a bare crown.
 */
export function createFallingLeaves(scene) {
  const root = new THREE.Group()
  root.name = 'fallingLeaves'
  scene.add(root)

  const count = 110
  const map = leafTexture()
  const positions = new Float32Array(count * 3)
  const colors = new Float32Array(count * 3)
  const spin = new Float32Array(count)
  const drift = new Float32Array(count)
  const fall = new Float32Array(count)
  const sourceOf = new Int16Array(count)

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 1] = -10
    const c = new THREE.Color(AUTUMN_COLORS[i % AUTUMN_COLORS.length])
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
    spin[i] = Math.random() * Math.PI * 2
    drift[i] = 0.35 + Math.random() * 0.9
    fall[i] = 0.75 + Math.random() * 1.35
    sourceOf[i] = -1
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      map,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      size: 0.28,
      sizeAttenuation: true,
      alphaTest: 0.12,
    }),
  )
  points.material.fog = true
  points.visible = false
  root.add(points)

  let strength = 0
  let tree = null
  /** @type {Float32Array|null} tree-local xyz triplets from leafFrames */
  let sources = null
  const world = new THREE.Vector3()
  const local = new THREE.Vector3()

  function collectSources(model) {
    if (!model) return null
    const habit = model.recipe?.habit || model.parameters?.habit
    // Bare seasonal forms have no canopy left to shed from.
    if (habit === 'winter' || habit === 'dead') return null
    const density = model.recipe?.density ?? model.parameters?.density
    if (density != null && density < 0.08) return null
    const leaves = getLeafTransforms(model)
    // Broadleaf cards only — conifer "shoot" sprays stay on the tree.
    const blades = leaves.filter((l) => l.kind === 'leaf')
    if (!blades.length) return null
    const out = new Float32Array(blades.length * 3)
    for (let i = 0; i < blades.length; i++) {
      out[i * 3] = blades[i].position[0]
      out[i * 3 + 1] = blades[i].position[1]
      out[i * 3 + 2] = blades[i].position[2]
    }
    return out
  }

  function spawnAt(i, arr) {
    if (!sources || !tree) {
      arr[i * 3 + 1] = -10
      sourceOf[i] = -1
      return
    }
    const n = sources.length / 3
    const idx = (Math.random() * n) | 0
    sourceOf[i] = idx
    local.set(sources[idx * 3], sources[idx * 3 + 1], sources[idx * 3 + 2])
    // Tiny jitter so many leaves leaving one card don't stack.
    local.x += (Math.random() - 0.5) * 0.12
    local.y += (Math.random() - 0.5) * 0.08
    local.z += (Math.random() - 0.5) * 0.12
    world.copy(local).applyMatrix4(tree.matrixWorld)
    arr[i * 3] = world.x
    arr[i * 3 + 1] = world.y
    arr[i * 3 + 2] = world.z
  }

  let lastModel = null
  let lastAmount = -1

  function apply(amount, model) {
    const next = model || null
    const amt = Math.max(0, Math.min(1, amount || 0))
    // paintSeason used to call this every frame → getLeafTransforms every frame = hitch city.
    if (next === lastModel && Math.abs(amt - lastAmount) < 0.02) {
      if (sources) {
        strength = amt
        points.material.opacity = strength * 0.88
        points.visible = strength > 0.04
      }
      return
    }
    lastModel = next
    lastAmount = amt
    tree = next
    sources = collectSources(tree)
    // No broadleaf attachments → no litter (matches Studio: bare / evergreen stay empty).
    strength = sources ? amt : 0
    points.visible = strength > 0.04
    points.material.opacity = strength * 0.88
    if (!points.visible) {
      const arr = geo.attributes.position.array
      for (let i = 0; i < count; i++) arr[i * 3 + 1] = -10
      geo.attributes.position.needsUpdate = true
      return
    }
    if (tree) tree.updateMatrixWorld(true)
    const arr = geo.attributes.position.array
    // Seed particles from real leaves once the crown is known.
    for (let i = 0; i < count; i++) {
      if (arr[i * 3 + 1] < 0 || sourceOf[i] < 0) spawnAt(i, arr)
    }
    geo.attributes.position.needsUpdate = true
  }

  function update(dt, wind = 0.5) {
    if (!points.visible || !sources || !tree) return
    tree.updateMatrixWorld(true)
    const arr = geo.attributes.position.array
    const t = performance.now() * 0.001
    const groundY = 0.04
    for (let i = 0; i < count; i++) {
      spin[i] += dt * (1.1 + drift[i])
      arr[i * 3 + 1] -= fall[i] * dt * (0.65 + strength * 0.7)
      arr[i * 3] += Math.sin(t * 1.2 + spin[i]) * drift[i] * dt * 1.1 + wind * 0.7 * dt
      arr[i * 3 + 2] += Math.cos(t * 0.95 + spin[i]) * drift[i] * 0.55 * dt
      if (arr[i * 3 + 1] < groundY) spawnAt(i, arr)
    }
    geo.attributes.position.needsUpdate = true
    points.material.size = 0.22 + strength * 0.18
  }

  function dispose() {
    scene.remove(root)
    geo.dispose()
    points.material.dispose()
    map.dispose()
  }

  return { apply, update, dispose, root }
}
