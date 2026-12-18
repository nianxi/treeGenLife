import * as THREE from 'three'

export function createStarfield(scene) {
  const count = 900
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const r = 80 + Math.random() * 40
    const theta = Math.random() * Math.PI * 2
    const phi = Math.acos(0.15 + Math.random() * 0.75)
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
    positions[i * 3 + 1] = r * Math.cos(phi)
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const stars = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      color: 0xfff6e0,
      size: 0.55,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  )
  stars.material.fog = false
  stars.visible = false
  scene.add(stars)

  function setNight(amount) {
    const a = Math.max(0, Math.min(1, amount))
    stars.visible = a > 0.08
    stars.material.opacity = a * 0.9
  }

  function dispose() {
    scene.remove(stars)
    geo.dispose()
    stars.material.dispose()
  }

  return { setNight, dispose, object: stars }
}
