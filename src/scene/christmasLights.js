import * as THREE from 'three'

/**
 * Port of TreeGen Studio's viewport Christmas lights (editor/tree-lights.js).
 * Warm C7 bulbs + camera glare + volume-lit needles — not UnrealBloom washout.
 */

const WARM = ['#ffa64a', '#ffae58', '#ffb766']
const ROWS = 48
const SECTORS = 40
const KEEP = 12

function mulberry(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s ^ (s >>> 15), s | 1) + Math.imul(s ^ (s >>> 7), s | 61)) >>> 0
    return (s >>> 0) / 4294967296
  }
}

function crownCells(tree, rng) {
  const leaf = tree.children.find((c) => c.isMesh && c.name === 'leaf') || tree.children[1]
  if (!leaf?.geometry?.attributes?.position || !leaf.geometry.index) return null
  const { position, index } = {
    position: leaf.geometry.attributes.position,
    index: leaf.geometry.index,
  }
  const box = new THREE.Box3()
  const p = new THREE.Vector3()
  const stride = Math.max(1, Math.floor(index.count / 160000))
  const points = []
  for (let i = 0; i < index.count; i += stride) {
    p.fromBufferAttribute(position, index.getX(i))
    box.expandByPoint(p)
    points.push(p.x, p.y, p.z)
  }
  if (!points.length) return null
  const height = Math.max(0.001, box.max.y - box.min.y)
  const row = (y) => Math.min(ROWS - 1, Math.floor(((y - box.min.y) / height) * ROWS))
  const axis = Array.from({ length: ROWS }, () => [0, 0, 0])
  for (let i = 0; i < points.length; i += 3) {
    const a = axis[row(points[i + 1])]
    a[0] += points[i]
    a[1] += points[i + 2]
    a[2]++
  }
  for (const [i, a] of axis.entries()) {
    if (a[2]) {
      a[0] /= a[2]
      a[1] /= a[2]
    } else if (i) axis[i] = [...axis[i - 1]]
  }
  const cells = Array.from({ length: ROWS * SECTORS }, () => ({ seen: 0, reach: 0, points: [] }))
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [points[i], points[i + 1], points[i + 2]]
    const r = row(y)
    const dx = x - axis[r][0]
    const dz = z - axis[r][1]
    const radius = Math.hypot(dx, dz)
    const sector = Math.floor(((Math.atan2(dz, dx) / (2 * Math.PI) + 1) % 1) * SECTORS) % SECTORS
    const cell = cells[r * SECTORS + sector]
    cell.reach = Math.max(cell.reach, radius)
    cell.seen++
    const slot = cell.points.length < KEEP ? cell.points.length : Math.floor(rng() * cell.seen)
    if (slot < KEEP) cell.points[slot] = [x, y, z, radius]
  }
  const reach = axis.map((_, r) => {
    let sum = 0
    for (let s = 0; s < SECTORS; s++) sum += cells[r * SECTORS + s].reach
    return sum / SECTORS
  })
  return { box, height, cells, axis, reach }
}

function placeBulbs(tree, seed = 1) {
  const recipeSeed = tree.recipe?.seed ?? 1
  const rng = mulberry((recipeSeed ^ 0x2512) + seed)
  const crown = crownCells(tree, rng)
  if (!crown) return { bulbs: [], height: 1, box: new THREE.Box3(), spacing: 0.2 }
  const { box, height, cells, reach } = crown
  let area = 0
  for (const r of reach) area += (2 * Math.PI * r * height) / ROWS
  // Studio allows up to ~1100; realtime + life sim needs a lighter crown.
  const total = THREE.MathUtils.clamp(Math.round((area / (height * height)) * 700), 180, 520)
  const along = Math.sqrt(area / total / 1.7)
  const pitch = along * 1.7
  const bulbs = []
  let angle = rng() * 6.28
  let y = 0
  for (let guard = 0; y < height && guard < 4000; guard++) {
    const at = Math.min(ROWS - 1, Math.floor((y / height) * ROWS))
    const radius = Math.max(reach[at], height * 0.012)
    const step = Math.min(1.3, along / radius) * (0.8 + rng() * 0.4)
    angle += step
    y += (pitch * step) / (2 * Math.PI)
    const wave = y + Math.sin(angle * 5.3) * pitch * 0.3
    const r = THREE.MathUtils.clamp(Math.floor((wave / height) * ROWS), 0, ROWS - 1)
    const s = Math.floor((((angle / (2 * Math.PI)) % 1) + 1) * SECTORS) % SECTORS
    const cell = cells[r * SECTORS + s]
    if (!cell.points.length) continue
    const target = cell.reach * (rng() < 0.24 ? 0.4 + rng() * 0.3 : 0.84 + rng() * 0.16)
    let best = cell.points[0]
    for (const point of cell.points) {
      if (Math.abs(point[3] - target) < Math.abs(best[3] - target)) best = point
    }
    bulbs.push({ x: best[0], y: best[1], z: best[2], phase: rng(), order: bulbs.length })
  }
  return { bulbs, height, box, spacing: along }
}

function lightVolume(bulbs, box, height) {
  const pad = height * 0.09
  const min = box.min.clone().subScalar(pad)
  const size = box.getSize(new THREE.Vector3()).addScalar(2 * pad)
  const cell = Math.max(size.y / 40, size.x / 32, size.z / 32)
  const n = ['x', 'y', 'z'].map((k) => Math.max(4, Math.ceil(size[k] / cell)))
  size.set(n[0], n[1], n[2]).multiplyScalar(cell)
  const count = n[0] * n[1] * n[2]
  const colour = new Float32Array(count * 4)
  const way = new Float32Array(count * 4)
  const range = Math.ceil((height * 0.085) / cell)
  const soft = (cell * 0.75) ** 2
  const fade = height * 0.026
  for (const { x, y, z, rgb } of bulbs) {
    const c = [(x - min.x) / cell - 0.5, (y - min.y) / cell - 0.5, (z - min.z) / cell - 0.5]
    const from = c.map((v) => Math.max(0, Math.floor(v) - range))
    const to = c.map((v, i) => Math.min(n[i] - 1, Math.ceil(v) + range))
    for (let k = from[2]; k <= to[2]; k++) {
      for (let j = from[1]; j <= to[1]; j++) {
        for (let i = from[0]; i <= to[0]; i++) {
          const dx = (c[0] - i) * cell
          const dy = (c[1] - j) * cell
          const dz = (c[2] - k) * cell
          const d2 = dx * dx + dy * dy + dz * dz
          const d = Math.sqrt(d2)
          const e = (soft / (d2 + soft)) * Math.exp(-d / fade)
          const o = 4 * (i + n[0] * (j + n[1] * k))
          for (let q = 0; q < 3; q++) colour[o + q] += e * rgb[q]
          way[o] += (e * dx) / (d + 1e-5)
          way[o + 1] += (e * dy) / (d + 1e-5)
          way[o + 2] += (e * dz) / (d + 1e-5)
          way[o + 3] += e
        }
      }
    }
  }
  let sum = 0
  for (const { x, y, z } of bulbs) {
    const i = Math.floor((x - min.x) / cell)
    const j = Math.floor((y - min.y) / cell)
    const k = Math.floor((z - min.z) / cell)
    sum += way[4 * (i + n[0] * (j + n[1] * k)) + 3]
  }
  const gain = bulbs.length / Math.max(1e-6, sum)
  for (let o = 0; o < way.length; o += 4) {
    for (let q = 0; q < 3; q++) {
      colour[o + q] = THREE.DataUtils.toHalfFloat(Math.min(60, colour[o + q] * gain))
      way[o + q] = way[o + q] / Math.max(1e-6, way[o + 3])
    }
    way[o + 3] = 1
  }
  const texture = (data, type) => {
    const t = new THREE.Data3DTexture(data, ...n)
    t.format = THREE.RGBAFormat
    t.type = type
    t.minFilter = t.magFilter = THREE.LinearFilter
    t.unpackAlignment = 1
    t.needsUpdate = true
    return t
  }
  return {
    min,
    size,
    colour: texture(Uint16Array.from(colour), THREE.HalfFloatType),
    way: texture(
      Uint8Array.from(way, (v) => Math.round(v * 127.5 + 127.5)),
      THREE.UnsignedByteType,
    ),
  }
}

const additive = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
}

const twinkleGLSL = `
uniform float time, twinkle;
float shine(float phase){
  float a=sin(time*(1.1+phase*1.7)+phase*61.);
  return mix(1.,.5+.62*smoothstep(-.9,.5,a),twinkle);
}`

const profile = [
  [0, -0.5],
  [0.3, -0.5],
  [0.3, 0.05],
  [0.5, 0.35],
  [0.44, 0.95],
  [0.2, 1.4],
  [0, 1.55],
].map(([x, y]) => new THREE.Vector2(x, y))

function bulbMesh(bulbs, size, uniforms) {
  const shape = new THREE.LatheGeometry(profile, 7)
  const sp = shape.attributes.position
  const count = sp.count
  const position = new Float32Array(bulbs.length * count * 3)
  const colour = new Float32Array(bulbs.length * count * 4)
  const index = new Uint32Array(bulbs.length * shape.index.count)
  const q = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0)
  const dir = new THREE.Vector3()
  const v = new THREE.Vector3()
  for (const [b, bulb] of bulbs.entries()) {
    dir.set(Math.sin(bulb.phase * 40), 0.8 - bulb.phase * 1.5, Math.cos(bulb.phase * 97)).normalize()
    q.setFromUnitVectors(up, dir)
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(sp, i)
      const glass = v.y > 0
      v.multiplyScalar(size).applyQuaternion(q)
      position.set([bulb.x + v.x, bulb.y + v.y, bulb.z + v.z], (b * count + i) * 3)
      const c = glass ? bulb.rgb.map((x) => 0.35 + x * 1.25) : [0.012, 0.03, 0.018]
      colour.set([...c, glass ? bulb.phase : -1], (b * count + i) * 4)
    }
    for (let i = 0; i < shape.index.count; i++) {
      index[b * shape.index.count + i] = shape.index.getX(i) + b * count
    }
  }
  shape.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('tint', new THREE.BufferAttribute(colour, 4))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  return new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `attribute vec4 tint;varying vec3 colour;${twinkleGLSL}
      void main(){
        #include <begin_vertex>
        colour=tint.rgb*(tint.a<0.?1.:shine(tint.a));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);
      }`,
      fragmentShader: `varying vec3 colour;
      void main(){gl_FragColor=vec4(colour,1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
}

function wireMesh(bulbs, spacing) {
  const position = []
  const steps = 4
  for (let i = 1; i < bulbs.length; i++) {
    const a = bulbs[i - 1]
    const b = bulbs[i]
    const length = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
    if (length > spacing * 2.2) continue
    const at = (t) => [
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t - length * 0.22 * t * (1 - t),
      a.z + (b.z - a.z) * t,
    ]
    for (let s = 0; s < steps; s++) position.push(...at(s / steps), ...at((s + 1) / steps))
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0x13301f }))
}

function glareMesh(bulbs, size, height, uniforms) {
  const n = bulbs.length
  const position = new Float32Array(n * 12)
  const corner = new Float32Array(n * 8)
  const tint = new Float32Array(n * 16)
  const index = new Uint32Array(n * 6)
  for (const [b, bulb] of bulbs.entries()) {
    for (let i = 0; i < 4; i++) {
      position.set([bulb.x, bulb.y, bulb.z], (b * 4 + i) * 3)
      corner.set([i & 1 ? 1 : -1, i & 2 ? 1 : -1], (b * 4 + i) * 2)
      tint.set([...bulb.rgb, bulb.phase], (b * 4 + i) * 4)
    }
    index.set(
      [0, 1, 2, 2, 1, 3].map((i) => i + b * 4),
      b * 6,
    )
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3))
  geometry.setAttribute('corner', new THREE.BufferAttribute(corner, 2))
  geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 4))
  geometry.setIndex(new THREE.BufferAttribute(index, 1))
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      ...additive,
      uniforms: { ...uniforms, size: { value: size * 11 }, lift: { value: height * 0.02 } },
      vertexShader: `attribute vec2 corner;attribute vec4 tint;
      uniform float size,lift;varying vec2 at;varying vec3 colour;varying float spin,near;${twinkleGLSL}
      void main(){
        #include <begin_vertex>
        vec4 view=modelViewMatrix*vec4(transformed,1.);
        float radius=max(size*(.75+.5*fract(tint.a*7.3)),-view.z*.0062);
        near=smoothstep(.012,.06,radius/-view.z);
        view.xyz*=1.-lift/max(lift*2.,length(view.xyz));
        view.xy+=corner*radius;
        at=corner;spin=tint.a*1.6;colour=tint.rgb*shine(tint.a);
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `varying vec2 at;varying vec3 colour;varying float spin,near;
      void main(){
        float r=length(at);if(r>1.)discard;
        float edge=1.-r;
        float core=exp(-r*r*150.);
        float halo=.16*exp(-r*r*16.)+.05*edge*edge;
        float a=atan(at.y,at.x)+spin;
        float rays=pow(abs(cos(a*3.)),26.)*.2*exp(-r*5.5);
        vec3 light=colour*(halo+rays+core*1.4*(1.-near*.8))+vec3(1.,.95,.86)*core*.85*(1.-near);
        light*=1.-near*.35;
        gl_FragColor=vec4(light*edge,1.);
      }`,
    }),
  )
  mesh.renderOrder = 6
  return mesh
}

function hazeMesh(box, rgb) {
  const size = box.getSize(new THREE.Vector3())
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      ...additive,
      depthTest: false,
      uniforms: {
        centre: { value: box.getCenter(new THREE.Vector3()) },
        span: { value: new THREE.Vector2(Math.max(size.x, size.z) * 1.15, size.y * 0.85) },
        tint: { value: new THREE.Color(...rgb) },
      },
      vertexShader: `uniform vec3 centre;uniform vec2 span;varying vec2 at;
      void main(){at=position.xy;vec4 v=viewMatrix*vec4(centre,1.);v.xy+=at*span;gl_Position=projectionMatrix*v;}`,
      fragmentShader: `uniform vec3 tint;varying vec2 at;
      void main(){float r=length(at);float f=max(0.,1.-r);gl_FragColor=vec4(tint*.2*f*f*(.4+f),1.);}`,
    }),
  )
  mesh.renderOrder = 5
  return mesh
}

const lightPars = `
uniform highp sampler3D tlColour,tlWay;
uniform vec3 tlMin,tlSize;
uniform float tlGain;
varying vec3 tlAt;
`

function litMaterial(source, leaf, uniforms) {
  const m = source.clone()
  if (leaf) {
    m.transparent = false
    m.opacity = 1
    m.depthWrite = true
    m.depthTest = true
    m.blending = THREE.NormalBlending
    m.alphaTest = 0.43
    m.alphaToCoverage = false
  }
  const prevKey = m.customProgramCacheKey?.bind(m)
  m.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '-treelights'
  const prevCompile = m.onBeforeCompile?.bind(m)
  m.onBeforeCompile = (shader, renderer) => {
    prevCompile?.(shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    if (!shader.vertexShader.includes('tlAt')) {
      shader.vertexShader =
        'varying vec3 tlAt;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          'tlAt=position;\n#include <project_vertex>',
        )
    }
    if (!shader.fragmentShader.includes('tlColour')) {
      shader.fragmentShader =
        lightPars +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `{
          vec3 cell=(tlAt-tlMin)/tlSize;
          vec3 light=texture(tlColour,cell).rgb*tlGain;
          vec3 way=texture(tlWay,cell).xyz*2.-1.;
          vec3 toward=normalize((viewMatrix*vec4(way+1.e-4,0.)).xyz);
          float facing=dot(normal,toward)*min(1.,length(way)*1.6);
          light*=${leaf ? '.3+.35*abs(facing)+.75*max(0.,facing)' : '.2+1.1*max(0.,facing)'};
          vec3 skin=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.33))),.1)+.01;
          vec3 lit=skin*light;
          outgoingLight+=1.-exp(-lit);
        }
        #include <opaque_fragment>`,
        )
    }
  }
  m.needsUpdate = true
  return m
}

function patchTreeMaterials(tree, volumeUniforms) {
  const backups = []
  for (const mesh of tree.children) {
    if (!mesh.isMesh || !mesh.material) continue
    const source = mesh.material
    backups.push({ mesh, material: source })
    mesh.material = litMaterial(source, mesh.name === 'leaf', volumeUniforms)
  }
  return backups
}

function restoreTreeMaterials(backups) {
  if (!backups) return
  for (const { mesh, material } of backups) {
    mesh.material?.dispose?.()
    mesh.material = material
  }
}

/**
 * Studio-faithful Christmas lights hanging on a Blue Spruce (and other conifers).
 */
export function createChristmasLights(tree) {
  const group = new THREE.Group()
  group.name = 'christmasLights'

  const { bulbs, height, box, spacing } = placeBulbs(tree)
  if (!bulbs.length) return group

  const colours = WARM.map((hex) => new THREE.Color(hex).toArray())
  for (const bulb of bulbs) {
    bulb.rgb = colours[Math.floor(bulb.phase * colours.length)]
  }

  const size = THREE.MathUtils.clamp(height * 0.0036, 0.004, 0.1)
  const light = lightVolume(bulbs, box, height)
  const volume = {
    tlColour: { value: light.colour },
    tlWay: { value: light.way },
    tlMin: { value: light.min.clone() },
    tlSize: { value: light.size.clone() },
    tlGain: { value: 6.5 },
  }

  const shared = {
    time: { value: 0 },
    twinkle: { value: 1 },
  }

  const mean = [0, 1, 2].map(
    (q) => bulbs.reduce((s, b) => s + b.rgb[q], 0) / (bulbs.length || 1),
  )

  const globes = bulbMesh(bulbs, size, shared)
  const wire = wireMesh(bulbs, spacing)
  const glare = glareMesh(bulbs, size, height, shared)
  const haze = hazeMesh(box, mean)
  group.add(globes, wire, haze, glare)
  for (const mesh of group.children) mesh.frustumCulled = false

  const materialBackups = patchTreeMaterials(tree, volume)

  group.userData = {
    shared,
    volume,
    owned: [light.colour, light.way],
    materialBackups,
    tree,
    count: bulbs.length,
  }
  return group
}

export function setChristmasLightsVisible(lights, visible, winterNight = false) {
  if (!lights) return
  lights.visible = visible
  const shared = lights.userData.shared
  if (shared) {
    shared.twinkle.value = visible && winterNight ? 1 : visible ? 0.35 : 0
  }
  // Slightly softer volume when not deep night.
  const vol = lights.userData.volume
  if (vol) vol.tlGain.value = visible ? (winterNight ? 6.5 : 3.2) : 0
}

export function updateChristmasLights(lights, elapsed = 0) {
  if (!lights?.visible) return
  const shared = lights.userData.shared
  if (shared) shared.time.value = elapsed
}

export function disposeChristmasLights(lights) {
  if (!lights) return
  restoreTreeMaterials(lights.userData.materialBackups)
  lights.userData.materialBackups = null
  for (const tex of lights.userData.owned || []) tex.dispose?.()
  lights.traverse((obj) => {
    obj.geometry?.dispose?.()
    if (obj.material && !obj.material.isMaterial) return
    obj.material?.dispose?.()
  })
}
