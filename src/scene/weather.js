import * as THREE from 'three'

/**
 * Studio-style rain: thin billboard streaks with per-drop speed/length,
 * wind slant, and soft tapered alpha (reads as motion blur, not sewing needles).
 */
function createRainStreaks(count) {
  const base = new THREE.PlaneGeometry(2, 2)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = base.index
  geo.setAttribute('position', base.attributes.position)
  geo.setAttribute('uv', base.attributes.uv)

  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    seed[i * 4] = Math.random()
    seed[i * 4 + 1] = Math.random()
    seed[i * 4 + 2] = Math.random()
    seed[i * 4 + 3] = Math.random()
  }
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4))
  geo.instanceCount = count
  base.dispose()

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uWind: { value: 0.4 },
        uFall: { value: 1 },
        uDensity: { value: 0 },
        uOpacity: { value: 0 },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform float uWind;
      uniform float uFall;
      uniform float uDensity;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSplash;

      #include <common>
      #include <fog_pars_vertex>

      void main() {
        float a = seed.x;
        float b = seed.y;
        float c = seed.z;
        float d = seed.w;
        // Progressive density: only a growing share of drops are alive.
        if (d > uDensity) {
          vAlpha = 0.0;
          vSplash = 0.0;
          vUv = uv;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        // Fixed fall clock (intensity only gates density) — avoid rewind / upward rain.
        float rate = 1.15 + c * 0.55;
        float flight = fract(uTime * rate * 0.22 + c * 11.0 + a * 3.7);
        float fall = min(1.0, flight * 1.18);

        // Spread across a volume; each drop owns a random column.
        float x0 = (a - 0.5) * 38.0;
        float z0 = (b - 0.5) * 38.0;
        float slant = uWind * (1.1 + d * 0.9);
        vec3 world;
        world.x = x0 + slant * fall * 2.4 + 0.15 * sin(flight * 9.0 + d * 20.0);
        world.z = z0 + slant * 0.35 * fall + 0.12 * cos(flight * 7.0 + a * 15.0);
        world.y = mix(22.0, -0.4, fall);

        // Near the ground: shrink into a soft splash disc.
        float splash = smoothstep(0.84, 1.0, flight);
        vSplash = splash;
        vUv = uv;
        vAlpha = (1.0 - splash) * (0.55 + 0.45 * d) + splash * (1.0 - (flight - 0.84) / 0.16);

        // Streak aspect — thin + long = motion blur; splash is a small ring.
        float len = mix(0.55, 1.35, a) * (0.85 + uFall * 0.2);
        float wid = mix(0.012, 0.028, b);
        vec2 quad = position.xy;
        if (splash > 0.001) {
          float phase = (flight - 0.84) / 0.16;
          float rad = phase * (0.08 + b * 0.1);
          quad *= rad;
        } else {
          // Tilt the streak with the wind in view space.
          quad.x *= wid;
          quad.y *= len * 0.5;
          float ang = 0.12 + slant * 0.08;
          float cs = cos(ang);
          float sn = sin(ang);
          quad = vec2(quad.x * cs - quad.y * sn, quad.x * sn + quad.y * cs);
        }

        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        // Billboard in view space so streaks always face the camera.
        mv.xy += quad;
        gl_Position = projectionMatrix * mv;

        vec4 mvPosition = mv;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vAlpha;
      varying float vSplash;

      #include <common>
      #include <fog_pars_fragment>

      void main() {
        vec2 t = vUv;
        float alpha;
        if (vSplash > 0.45) {
          // Soft ground ripple.
          float r = length(t);
          alpha = (1.0 - smoothstep(0.15, 0.95, abs(r - 0.55))) * (1.0 - vSplash * 0.3);
          alpha *= 0.55;
        } else {
          // Studio rain streak: soft sides, brighter head, faded tail.
          float across = 1.0 - abs(t.x);
          float along = 1.0 - t.y; // head at +y after tilt
          float core = pow(max(0.0, across), 1.6);
          float taper = pow(max(0.0, along), 0.65) * (0.35 + 0.65 * smoothstep(-1.0, 0.4, t.y));
          alpha = core * taper * 0.55;
        }
        alpha *= uOpacity * clamp(vAlpha, 0.0, 1.0);
        if (alpha < 0.02) discard;
        vec3 col = mix(vec3(0.72, 0.84, 0.95), vec3(0.88, 0.94, 1.0), max(0.0, t.y));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }
    `,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  mesh.name = 'rainStreaks'
  return { mesh, count }
}

/**
 * Soft snow billboards (not gl_PointSize — those were ~2px and nearly invisible).
 * Matches Studio: random fall clocks, sway, soft white discs.
 */
function createSnowFlakes(count) {
  const base = new THREE.PlaneGeometry(2, 2)
  const geo = new THREE.InstancedBufferGeometry()
  geo.index = base.index
  geo.setAttribute('position', base.attributes.position)
  geo.setAttribute('uv', base.attributes.uv)

  const seed = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    seed[i * 4] = Math.random()
    seed[i * 4 + 1] = Math.random()
    seed[i * 4 + 2] = Math.random()
    seed[i * 4 + 3] = Math.random()
  }
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4))
  geo.instanceCount = count
  base.dispose()

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uWind: { value: 0.4 },
        uFall: { value: 1 },
        uDensity: { value: 0 },
        uOpacity: { value: 0 },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute vec4 seed;
      uniform float uTime;
      uniform float uWind;
      uniform float uFall;
      uniform float uDensity;
      varying vec2 vUv;
      varying float vAlpha;

      #include <common>
      #include <fog_pars_vertex>

      void main() {
        float a = seed.x;
        float b = seed.y;
        float c = seed.z;
        float d = seed.w;
        // Flakes join in waves — sparse first, then denser.
        if (d > uDensity) {
          vAlpha = 0.0;
          vUv = uv;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        // Fall clock must NOT depend on uFall — easing intensity was rewinding
        // the phase and making flakes float upward as snow cleared.
        float rate = 0.075 + a * 0.095;
        float fall = fract(c * 13.0 + uTime * rate);
        float x0 = (a - 0.5) * 36.0;
        float z0 = (b - 0.5) * 36.0;
        vec3 world;
        world.x = x0 + fall * 1.4 * uWind + 0.55 * sin(11.0 * fall + a * 90.0);
        world.z = z0 + 0.5 * cos(14.0 * fall + b * 30.0) + fall * uWind * 0.35;
        world.y = mix(18.0, -0.2, fall);

        vUv = uv;
        vAlpha = 0.75 + 0.25 * d;
        vAlpha *= 1.0 - smoothstep(0.92, 1.0, fall);

        float rad = mix(0.045, 0.11, d);
        vec2 quad = position.xy * rad;
        // Slow tumble so flakes aren't flat stamps.
        float ang = fall * 6.0 + d * 6.28;
        float cs = cos(ang);
        float sn = sin(ang);
        quad = vec2(quad.x * cs - quad.y * sn, quad.x * sn + quad.y * cs);

        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        mv.xy += quad;
        gl_Position = projectionMatrix * mv;
        vec4 mvPosition = mv;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vAlpha;

      #include <common>
      #include <fog_pars_fragment>

      void main() {
        // UVs are 0–1 on the quad — center the disc or it reads as a quarter-circle.
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float soft = 1.0 - smoothstep(0.15, 0.92, r);
        float a = soft * soft * uOpacity * vAlpha;
        if (a < 0.03) discard;
        gl_FragColor = vec4(0.95, 0.98, 1.0, a);
        #include <fog_fragment>
      }
    `,
  })

  const mesh = new THREE.Mesh(geo, mat)
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.renderOrder = 3
  mesh.name = 'snowFlakes'
  return { mesh, count }
}

/** Soft drifting motes — mist / drought dust / spring insects (GPU time wrap). */
function createMoteField(count, colorHex, sizeWorld, speedY) {
  const positions = new Float32Array(count * 3)
  const aPhase = new Float32Array(count)
  const aSpeed = new Float32Array(count)
  const aDrift = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 36
    positions[i * 3 + 1] = 0
    positions[i * 3 + 2] = (Math.random() - 0.5) * 36
    aPhase[i] = Math.random()
    aSpeed[i] = 0.35 + Math.random() * 0.65
    aDrift[i] = Math.random() * Math.PI * 2
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('aPhase', new THREE.BufferAttribute(aPhase, 1))
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(aSpeed, 1))
  geo.setAttribute('aDrift', new THREE.BufferAttribute(aDrift, 1))
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    blending: THREE.NormalBlending,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uWind: { value: 0.4 },
        uOpacity: { value: 0 },
        uSize: { value: sizeWorld },
        uSpeedY: { value: speedY },
        uColor: { value: new THREE.Color(colorHex) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.25) },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aSpeed;
      attribute float aDrift;
      uniform float uTime;
      uniform float uWind;
      uniform float uSize;
      uniform float uSpeedY;
      uniform float uPixelRatio;
      varying float vAlpha;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float span = 16.0;
        float y = fract(aPhase - uTime * aSpeed * uSpeedY) * span;
        float sway = sin(uTime * (1.2 + aSpeed) + aDrift) * 0.9;
        float x = mod(position.x + 18.0 + uTime * uWind * 0.35 + sway, 36.0) - 18.0;
        float z = mod(position.z + 18.0 + cos(uTime * 0.7 + aDrift) * 0.6, 36.0) - 18.0;
        vAlpha = smoothstep(0.0, 1.2, y) * smoothstep(span, span - 2.5, y);
        vec3 transformed = vec3(x, y, z);
        #include <project_vertex>
        #include <fog_vertex>
        gl_PointSize = uSize * (160.0 * uPixelRatio) / max(55.0, -mvPosition.z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying float vAlpha;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float soft = 1.0 - smoothstep(0.15, 0.5, r);
        gl_FragColor = vec4(uColor, uOpacity * vAlpha * soft);
        #include <fog_fragment>
      }
    `,
  })
  const points = new THREE.Points(geo, mat)
  points.visible = false
  points.frustumCulled = false
  points.renderOrder = 2
  return points
}

export function createWeatherSystem(scene, gfx = {}) {
  const root = new THREE.Group()
  root.name = 'weather'
  scene.add(root)

  // Counts scale with GPU tier — low/software paths keep the same shaders, fewer instances.
  const rainN = Math.max(40, gfx.rainCount ?? 1100)
  const snowN = Math.max(40, gfx.snowCount ?? 1600)
  const mistN = Math.max(20, gfx.mistCount ?? 220)
  const dustN = Math.max(20, gfx.dustCount ?? 280)
  const bugN = Math.max(12, gfx.bugCount ?? 160)

  const { mesh: rain } = createRainStreaks(rainN)
  const { mesh: snow } = createSnowFlakes(snowN)
  const mist = createMoteField(mistN, 0xb8c8d4, 0.55, 0.012)
  const dust = createMoteField(dustN, 0xd2b48c, 0.22, 0.035)
  // Spring midges — soft fluorescent dots (not dark litter specks).
  const bugs = createMoteField(bugN, 0xb8ff6a, 0.11, -0.015)
  mist.material.blending = THREE.AdditiveBlending
  dust.material.uniforms.uColor.value.set(0xc4a574)
  bugs.material.blending = THREE.AdditiveBlending
  bugs.material.uniforms.uColor.value.set(0xc8ff7a)
  bugs.material.uniforms.uSize.value = 0.12

  root.add(rain, snow, mist, dust, bugs)

  let current = {
    rain: 0,
    snow: 0,
    mist: 0,
    moss: 0,
    drought: 0,
    insects: 0,
    storm: 0,
    fire: 0,
  }
  let targetRain = 0
  let targetSnow = 0
  let shownRain = 0
  let shownSnow = 0
  let shownMist = 0
  let shownDust = 0
  let shownBugs = 0
  let elapsed = 0
  let lightning = 0
  let nextBolt = 2 + Math.random() * 4

  function apply(weather) {
    current = {
      rain: weather?.rain ?? 0,
      snow: weather?.snow ?? 0,
      mist: weather?.mist ?? 0,
      moss: weather?.moss ?? 0,
      drought: weather?.drought ?? 0,
      insects: weather?.insects ?? 0,
      storm: weather?.storm ?? 0,
      fire: weather?.fire ?? 0,
    }
    targetRain = Math.max(current.rain, current.storm * 0.95)
    targetSnow = current.snow
  }

  function easeToward(shown, target, dt, upRate, downRate) {
    const rate = target > shown ? upRate : downRate
    return shown + (target - shown) * Math.min(1, dt * rate)
  }

  function update(dt, wind = 0.4) {
    elapsed += dt
    // Roll in ~1s; clear out a bit slower (~1.5–2s) so endings also feel sequential.
    shownRain = easeToward(shownRain, targetRain, dt, 2.6, 1.35)
    shownSnow = easeToward(shownSnow, targetSnow, dt, 2.4, 1.2)
    const mistT = Math.max(current.mist, current.moss * 0.35)
    const dustT = Math.max(current.drought * 0.9, current.fire * 0.35)
    const bugsT = current.insects
    shownMist = easeToward(shownMist, mistT, dt, 2.4, 1.4)
    shownDust = easeToward(shownDust, dustT, dt, 2.4, 1.4)
    shownBugs = easeToward(shownBugs, bugsT, dt, 2.6, 1.5)

    const raining = shownRain > 0.015
    rain.visible = raining
    if (raining) {
      const u = rain.material.uniforms
      u.uTime.value = elapsed
      u.uWind.value = wind + current.storm * 1.2
      u.uFall.value = shownRain
      // Density thins out on the way down — last drops linger, not a hard cut.
      u.uDensity.value = Math.min(1, shownRain * 1.05 + current.storm * 0.08)
      u.uOpacity.value = Math.min(0.7, 0.18 + shownRain * 0.42 + current.storm * 0.08)
    }

    const snowing = shownSnow > 0.015
    snow.visible = snowing
    if (snowing) {
      const u = snow.material.uniforms
      u.uTime.value = elapsed
      u.uWind.value = wind
      u.uFall.value = shownSnow
      u.uDensity.value = Math.min(1, Math.pow(Math.max(0, shownSnow), 0.85))
      u.uOpacity.value = Math.min(0.9, 0.35 + shownSnow * 0.5)
    }

    mist.visible = shownMist > 0.06
    if (mist.visible) {
      const u = mist.material.uniforms
      u.uTime.value = elapsed
      u.uWind.value = wind * 0.35
      u.uOpacity.value = Math.min(0.35, shownMist * 0.42)
      u.uSize.value = 0.45 + shownMist * 0.35
    }

    dust.visible = shownDust > 0.06
    if (dust.visible) {
      const u = dust.material.uniforms
      u.uTime.value = elapsed
      u.uWind.value = wind * 0.9
      u.uOpacity.value = Math.min(0.4, shownDust * 0.45)
      u.uSize.value = 0.16 + shownDust * 0.12
    }

    bugs.visible = shownBugs > 0.08
    if (bugs.visible) {
      const u = bugs.material.uniforms
      u.uTime.value = elapsed
      u.uWind.value = 0.12 + wind * 0.2
      // Additive glow reads as tiny firefly / midge lamps.
      u.uOpacity.value = Math.min(0.95, 0.28 + shownBugs * 0.7)
      u.uSize.value = 0.1 + shownBugs * 0.08
      u.uColor.value.setRGB(0.72 + shownBugs * 0.15, 1.0, 0.38 + shownBugs * 0.12)
    }

    // Summer storm lightning — brief exposure kick for the world paint.
    lightning *= Math.exp(-dt * 6)
    if (current.storm > 0.4) {
      nextBolt -= dt
      if (nextBolt <= 0) {
        lightning = 0.55 + Math.random() * 0.7
        nextBolt = 1.6 + Math.random() * 4.5
      }
    } else {
      nextBolt = 2 + Math.random() * 3
    }
  }

  function getFlash() {
    return lightning
  }

  function getMoss() {
    return current.moss
  }

  function dispose() {
    scene.remove(root)
    for (const obj of [rain, snow, mist, dust, bugs]) {
      obj.geometry.dispose()
      obj.material.dispose()
    }
  }

  return { apply, update, dispose, root, getFlash, getMoss }
}
