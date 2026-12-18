import * as THREE from 'three'

function cloudTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, size, size)

  const blobs = [
    [0.5, 0.52, 0.28],
    [0.32, 0.5, 0.2],
    [0.68, 0.48, 0.22],
    [0.42, 0.4, 0.16],
    [0.6, 0.4, 0.15],
    [0.5, 0.62, 0.18],
  ]
  for (const [ux, uy, ur] of blobs) {
    const x = ux * size
    const y = uy * size
    const r = ur * size
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, 'rgba(255,255,255,0.85)')
    g.addColorStop(0.45, 'rgba(255,255,255,0.35)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/** Soft billboard clouds — cheap daytime sky interest without a volume cloud system. */
export function createCloudField(scene) {
  const root = new THREE.Group()
  root.name = 'Clouds'
  scene.add(root)

  const map = cloudTexture()
  const mats = []
  const sprites = []
  const count = 10

  for (let i = 0; i < count; i++) {
    const mat = new THREE.SpriteMaterial({
      map,
      transparent: true,
      depthWrite: false,
      opacity: 0,
      color: '#ffffff',
      fog: false,
    })
    mats.push(mat)
    const sprite = new THREE.Sprite(mat)
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4
    const r = 55 + Math.random() * 70
    const y = 28 + Math.random() * 36
    sprite.position.set(Math.cos(a) * r, y, Math.sin(a) * r)
    const s = 22 + Math.random() * 28
    const sx = s * (1.2 + Math.random() * 0.6)
    const sy = s * 0.55
    sprite.scale.set(sx, sy, 1)
    sprite.userData.baseY = y
    sprite.userData.baseSx = sx
    sprite.userData.baseSy = sy
    sprite.userData.speed = 0.35 + Math.random() * 0.55
    sprite.userData.phase = Math.random() * Math.PI * 2
    root.add(sprite)
    sprites.push(sprite)
  }

  let amount = 0

  function setSky(night = 0, overcast = 0) {
    const day = Math.max(0, 1 - night * 1.2)
    const storm = overcast > 0.28
    // Clear: sparse pale wisps. Rain: dense dark blanket — no blue sky showing through.
    amount = storm ? day * (0.7 + overcast * 0.28) : day * 0.55
    const visible = amount > 0.05
    root.visible = visible
    const boost = storm ? 1.7 : 1
    for (let i = 0; i < sprites.length; i++) {
      const mat = mats[i]
      const sprite = sprites[i]
      mat.opacity = visible ? (storm ? Math.min(0.95, 0.55 + overcast * 0.4) : amount * 0.42) : 0
      mat.color.set(storm ? '#353c44' : '#e4eef8')
      sprite.scale.set(sprite.userData.baseSx * boost, sprite.userData.baseSy * boost, 1)
    }
  }

  function update(dt, wind = 0.4) {
    if (!root.visible) return
    const t = performance.now() * 0.00015
    for (const sprite of sprites) {
      sprite.position.x += sprite.userData.speed * wind * dt * 1.8
      sprite.position.y =
        sprite.userData.baseY + Math.sin(t + sprite.userData.phase) * 1.2
      if (sprite.position.x > 140) sprite.position.x = -140
      if (sprite.position.x < -140) sprite.position.x = 140
    }
  }

  function dispose() {
    scene.remove(root)
    map.dispose()
    for (const mat of mats) mat.dispose()
  }

  return { setSky, update, dispose, root }
}
