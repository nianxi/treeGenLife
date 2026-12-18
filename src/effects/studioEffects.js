/**
 * TreeGen Studio Model Effects — ported from
 * SamG-Coder/ProcThreeTree editor/effect-material.js + effect-surface.glsl.
 * Environment/Moss (fxAir.w), Damage/Insects (fxHarm.y), Damage/Fire (fxHarm.w).
 */
import * as THREE from 'three'
import noiseGlsl from './effect-noise.glsl?raw'
import paintGlsl from './effect-surface.glsl?raw'

const surface = noiseGlsl + paintGlsl

const varying = /* glsl */ `
varying vec3 fxPos;
varying float fxUp;
flat varying float fxBlade;
`

const bend = /* glsl */ `
fxPos=(position-fxRoot)/fxExtent;
fxUp=normal.y;
fxBlade=fxStride<1.?-1.:fract(sin(floor(float(gl_VertexID)/max(fxStride,1.))*.375+1.)*772.418);
float flex=fxPlant.z*fxHarm.z;
if(flex>0.){
  float weight=clamp(fxPos.y,0.,1.);
  float gust=.093+.024*sin(fxTime*2.32+fxPos.y*3.)+.009*sin(5.1*fxTime+fxPos.z*11.);
  transformed.x+=fxExtent*flex*weight*weight*gust;
  transformed.y-=fxExtent*flex*weight*max(0.,fxPos.x)*.13;
}
`

function makeUniforms() {
  return {
    fxSeason: { value: new THREE.Vector4(0, 0, 0, 0) },
    fxAir: { value: new THREE.Vector4(0, 0, 0, 0) },
    fxHarm: { value: new THREE.Vector4(0, 0, 0, 0) },
    fxPlant: { value: new THREE.Vector4() },
    fxWoody: { value: 1 },
    fxExtent: { value: 1 },
    fxRoot: { value: new THREE.Vector3() },
    fxHeight: { value: 1 },
    fxStride: { value: 0 },
    fxTime: { value: 2 },
    fxCycle: { value: new THREE.Vector2() },
  }
}

function patchMaterial(mesh, uniforms) {
  const source = mesh.material
  if (!source || source.userData?.studioFxPatched) return
  const leaf = mesh.name === 'leaf'
  const prevCompile = source.onBeforeCompile
  const prevKey = source.customProgramCacheKey?.bind(source)
  source.userData.studioFxPatched = true
  source.customProgramCacheKey = () => `${prevKey?.() || source.uuid}-studio-fx`
  source.onBeforeCompile = (shader) => {
    if (typeof prevCompile === 'function') prevCompile.call(source, shader)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      varying +
      /* glsl */ `
      uniform vec4 fxPlant, fxHarm;
      uniform float fxStride, fxTime, fxExtent;
      uniform vec3 fxRoot;
    ` +
      shader.vertexShader.replace('#include <project_vertex>', `${bend}\n#include <project_vertex>`)
    const mask = /* glsl */ `
      float fxLeaf=${leaf ? 'fxPlant.w' : '0.'};
      vec4 wear=fxWear(fxPos,fxBlade);
      #ifdef USE_MAP
      if(fxLeaf>.5 && fxHarm.y>0.)
        wear.z=max(wear.z,fxBites(vMapUv,fxBlade));
      #endif
      fxCull(fxPos,fxLeaf,wear);
    `
    shader.fragmentShader =
      varying +
      surface +
      shader.fragmentShader
        .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>\n${mask}`)
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
        vec3 glow;
        fxPaint(diffuseColor.rgb,roughnessFactor,glow,fxPos,fxUp,fxLeaf,wear);
        totalEmissiveRadiance+=glow;
        #include <lights_physical_fragment>`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `
        outgoingLight=fxVeil(outgoingLight,fxPos);
        #include <opaque_fragment>`,
        )
  }
  source.needsUpdate = true
}

/**
 * Attach Studio effect uniforms to a live createTree() mesh and drive
 * Moss / Insects / Fire from the seasonal weather picks.
 */
export function createStudioEffects() {
  const uniforms = makeUniforms()
  let attached = null

  function bindPlantFlags(tree, seed) {
    const size = new THREE.Vector3()
    const box = new THREE.Box3().setFromObject(tree)
    box.getSize(size)
    uniforms.fxExtent.value = Math.max(0.001, size.x, size.y, size.z)
    uniforms.fxHeight.value = size.y / uniforms.fxExtent.value
    box.getCenter(uniforms.fxRoot.value)
    uniforms.fxRoot.value.y = box.min.y

    const evergreen = !!seed?.evergreen
    const leaf = tree.children?.find?.((c) => c.name === 'leaf') || tree.children?.[1]
    const hasLeaves = !!(leaf?.geometry?.index?.count > 0)
    const bladeStride = leaf?.geometry?.userData?.bladeStride
    const posCount = leaf?.geometry?.attributes?.position?.count || 0
    const statsLeaves = tree.stats?.leaves
    const stride =
      leaf &&
      !tree.recipe?.asset &&
      !tree.recipe?.planes &&
      (bladeStride ?? (statsLeaves ? posCount / statsLeaves : 0))
    uniforms.fxStride.value = Number.isInteger(stride) && stride > 0 ? stride : 0
    uniforms.fxWoody.value = 1
    uniforms.fxPlant.value.set(
      Number(!evergreen),
      Number(evergreen),
      1,
      Number(hasLeaves),
    )
  }

  function attach(tree, seed = null) {
    detach()
    if (!tree) return
    attached = tree
    bindPlantFlags(tree, seed)
    tree.traverse((obj) => {
      if (obj.isMesh) patchMaterial(obj, uniforms)
    })
  }

  function detach() {
    attached = null
    uniforms.fxAir.value.set(0, 0, 0, 0)
    uniforms.fxHarm.value.set(0, 0, 0, 0)
    uniforms.fxSeason.value.set(0, 0, 0, 0)
  }

  /**
   * Studio Effects:
   * - Spring → Moss only
   * - Second summer → Insects may appear (Damage.y)
   * - Second autumn → Fire may appear (Damage.w)
   * First summer stays clear of Insects.
   */
  function sync(visual) {
    const seasonIndex = visual?.seasonIndex ?? -1
    const spring = seasonIndex === 0
    const secondSummer = !!visual?.secondSummer || (seasonIndex === 1 && visual?.seasonCard === 4)
    const secondAutumn = !!visual?.secondAutumn || (seasonIndex === 2 && visual?.seasonCard === 5)
    const w = visual?.weather || {}

    if (spring) {
      uniforms.fxSeason.value.set(0.55, 0, 0, 0)
      uniforms.fxHarm.value.set(0, 0, 0, 0)
      // Moss only on the ~30% 苔湿 pick — never at night.
      const night = visual?.night ?? 0
      const mossAmt = night > 0.28 ? 0 : (w.moss ?? 0)
      if (mossAmt > 0.25) {
        uniforms.fxAir.value.set(0, 0, 0, Math.min(1, 0.66 + mossAmt * 0.4))
      } else {
        uniforms.fxAir.value.set(0, 0, 0, 0)
      }
      return
    }

    uniforms.fxAir.value.set(0, 0, 0, 0)

    if (secondSummer && (w.insects ?? 0) > 0.25) {
      const insects = Math.min(1, 0.58 + (w.insects ?? 0) * 0.42)
      uniforms.fxSeason.value.set(0, 0.45, 0, 0)
      uniforms.fxHarm.value.set(0, insects, 0, 0)
      return
    }

    // Riparian / 水边 trees never take Studio Fire damage.
    if (secondAutumn && !visual?.riparian && (w.fire ?? 0) > 0.25) {
      const fire = Math.min(1, 0.55 + (w.fire ?? 0) * 0.4)
      const drought = Math.min(0.45, (w.drought ?? 0) * 0.5)
      uniforms.fxSeason.value.set(0, 0, 0.72, 0)
      uniforms.fxHarm.value.set(drought, 0, 0, fire)
      return
    }

    uniforms.fxSeason.value.set(0, 0, 0, 0)
    uniforms.fxHarm.value.set(0, 0, 0, 0)
  }

  function tick(dt = 1 / 60) {
    if (!attached) return
    uniforms.fxTime.value += Math.min(0.08, dt)
  }

  return { attach, detach, sync, tick, uniforms }
}
