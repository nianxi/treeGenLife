/**
 * Procedural seasonal / weather ambience (Web Audio).
 * Spring day birds · summer day cicadas · autumn night frogs / leaf fall · winter night wolf
 * Soft rain bed (no harsh white sizzle).
 */

function makeNoiseBuffer(ctx, seconds, color = 'white') {
  const rate = ctx.sampleRate
  const n = Math.max(1, Math.floor(seconds * rate))
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  let brown = 0
  let pink0 = 0
  let pink1 = 0
  let pink2 = 0
  for (let i = 0; i < n; i++) {
    const white = Math.random() * 2 - 1
    if (color === 'brown') {
      brown = (brown + 0.02 * white) / 1.02
      data[i] = Math.max(-1, Math.min(1, brown * 3.5))
    } else if (color === 'pink') {
      pink0 = 0.997 * pink0 + 0.029 * white
      pink1 = 0.985 * pink1 + 0.032 * white
      pink2 = 0.95 * pink2 + 0.05 * white
      data[i] = Math.max(-1, Math.min(1, (pink0 + pink1 + pink2 + white * 0.08) * 0.5))
    } else {
      data[i] = white
    }
  }
  return buffer
}

/** Soft distant rain — pink body + gentle mid sheen, no sandpaper highs. */
function makeRainBuffer(ctx) {
  const rate = ctx.sampleRate
  const n = Math.floor(rate * 3)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  let b0 = 0
  let b1 = 0
  let p = 0
  for (let i = 0; i < n; i++) {
    const white = Math.random() * 2 - 1
    p = 0.98 * p + 0.02 * white
    b0 = 0.995 * b0 + 0.005 * white
    b1 = 0.97 * b1 + 0.03 * white
    // Occasional soft droplet ticks.
    const drip = Math.random() < 0.002 ? (Math.random() * 2 - 1) * Math.exp(-((i % 200) / 40)) : 0
    data[i] = Math.max(-1, Math.min(1, p * 0.55 + b0 * 0.7 + b1 * 0.25 + drip * 0.15))
  }
  return buffer
}

function makeThunderBuffer(ctx) {
  const rate = ctx.sampleRate
  const n = Math.floor(rate * 2.6)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  let brown = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const white = Math.random() * 2 - 1
    brown = (brown + 0.03 * white) / 1.03
    const crack = Math.exp(-t * 9) * white * (t < 0.06 ? 0.7 : 0.08)
    const rumble = brown * 3.5 * Math.exp(-t * 0.95)
    data[i] = Math.max(-1, Math.min(1, crack * 0.4 + rumble))
  }
  return buffer
}

/** Short spring bird phrase — a few pitched notes with vibrato. */
function makeBirdBuffer(ctx) {
  const rate = ctx.sampleRate
  const notes = 3 + ((Math.random() * 3) | 0)
  const base = 1400 + Math.random() * 1600
  const dur = 0.12 + notes * 0.09
  const n = Math.floor(rate * dur)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const note = Math.min(notes - 1, Math.floor(t / (dur / notes)))
    const local = (t - note * (dur / notes)) / (dur / notes)
    const env = Math.sin(Math.PI * Math.min(1, local * 1.15)) ** 1.6
    const f = base * (1 + note * 0.12) * (1 + 0.035 * Math.sin(t * 55))
    const tone = Math.sin(2 * Math.PI * f * t)
    const air = Math.sin(2 * Math.PI * f * 2.01 * t) * 0.18
    data[i] = (tone + air) * env * 0.28
  }
  return buffer
}

/** Autumn night frog croak — low pulse with wet formant. */
function makeFrogBuffer(ctx) {
  const rate = ctx.sampleRate
  const dur = 0.28 + Math.random() * 0.18
  const n = Math.floor(rate * dur)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  const f0 = 110 + Math.random() * 70
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const u = t / dur
    const env = Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 1.3 * (1 - u * 0.35)
    const wobble = 1 + 0.18 * Math.sin(2 * Math.PI * (9 + Math.random() * 4) * t)
    const f = f0 * wobble * (1 - u * 0.12)
    const buzz = Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2.2 * t)
    const croak = Math.tanh(buzz * (2.2 + 1.5 * Math.sin(2 * Math.PI * 18 * t)))
    data[i] = croak * env * 0.32
  }
  return buffer
}

/** Summer day cicada — high buzz with rapid pulse envelope. */
function makeCicadaBuffer(ctx) {
  const rate = ctx.sampleRate
  const dur = 0.55 + Math.random() * 0.45
  const n = Math.floor(rate * dur)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  const carrier = 3200 + Math.random() * 1400
  const pulse = 42 + Math.random() * 28
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const u = t / dur
    const env = Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 0.7
    const trem = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(2 * Math.PI * pulse * t))
    const buzz =
      Math.sin(2 * Math.PI * carrier * t) * 0.55 +
      Math.sin(2 * Math.PI * carrier * 1.01 * t) * 0.28 +
      (Math.random() * 2 - 1) * 0.08
    data[i] = buzz * trem * env * 0.22
  }
  return buffer
}

/** Dry leaf scrape / tumble. */
function makeLeafBuffer(ctx) {
  const rate = ctx.sampleRate
  const dur = 0.18 + Math.random() * 0.25
  const n = Math.floor(rate * dur)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  let brown = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const u = t / dur
    const white = Math.random() * 2 - 1
    brown = (brown + 0.04 * white) / 1.04
    const env = Math.exp(-u * 3.2) * (0.4 + 0.6 * Math.sin(Math.PI * u))
    const scratch = white * (0.35 + 0.65 * Math.sin(t * 90 + u * 20))
    data[i] = Math.max(-1, Math.min(1, (brown * 2.2 + scratch * 0.55) * env * 0.45))
  }
  return buffer
}

/** Long winter wolf howl — rising then falling gliss. */
function makeWolfBuffer(ctx) {
  const rate = ctx.sampleRate
  const dur = 2.4 + Math.random() * 1.2
  const n = Math.floor(rate * dur)
  const buffer = ctx.createBuffer(1, n, rate)
  const data = buffer.getChannelData(0)
  const fStart = 280 + Math.random() * 60
  const fPeak = 520 + Math.random() * 120
  const fEnd = 220 + Math.random() * 50
  let phase = 0
  for (let i = 0; i < n; i++) {
    const t = i / rate
    const u = t / dur
    let f
    if (u < 0.35) f = fStart + (fPeak - fStart) * (u / 0.35)
    else f = fPeak + (fEnd - fPeak) * ((u - 0.35) / 0.65)
    f *= 1 + 0.02 * Math.sin(2 * Math.PI * 5.5 * t)
    phase += (2 * Math.PI * f) / rate
    const env =
      Math.min(1, u * 4) *
      Math.min(1, (1 - u) * 2.2) *
      (0.75 + 0.25 * Math.sin(2 * Math.PI * 2.2 * t))
    const tone = Math.sin(phase) + 0.22 * Math.sin(phase * 1.98) + 0.08 * Math.sin(phase * 3.01)
    data[i] = Math.tanh(tone * 1.1) * env * 0.38
  }
  return buffer
}

function layer(ctx, destination, buffer, { filterType = 'lowpass', freq = 800, q = 0.7 } = {}) {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = filterType
  filter.frequency.value = freq
  filter.Q.value = q
  const gain = ctx.createGain()
  gain.gain.value = 0
  src.connect(filter)
  filter.connect(gain)
  gain.connect(destination)
  src.start()
  return { src, filter, gain }
}

export function createAmbience() {
  let ctx = null
  let master = null
  let beds = null
  let weather = null
  let thunderBuf = null
  let birdPool = []
  let frogPool = []
  let cicadaPool = []
  let leafPool = []
  let wolfPool = []
  let birdTimer = 0
  let frogTimer = 0
  let cicadaTimer = 0
  let leafTimer = 0
  let wolfTimer = 0
  let nextThunder = 4
  let unlocked = false
  let muted = false
  let paused = false
  /** @type {Set<{src: AudioBufferSourceNode, filter: BiquadFilterNode, gain: GainNode}>} */
  const liveShots = new Set()

  const mix = {
    seasonIndex: 1,
    night: 0,
    rain: 0,
    snow: 0,
    wind: 0.3,
    storm: 0,
    insects: 0,
    mist: 0,
    leafFall: 0,
  }

  function stopShot(shot) {
    try {
      shot.src.onended = null
      shot.src.stop()
    } catch {
      /* already stopped */
    }
    try {
      shot.src.disconnect()
      shot.filter.disconnect()
      shot.gain.disconnect()
    } catch {
      /* ignore */
    }
    liveShots.delete(shot)
  }

  function stopAllShots() {
    for (const shot of [...liveShots]) stopShot(shot)
  }

  function oneshot(buffer, { gain = 0.2, filterType = 'lowpass', freq = 2000, when = 0 } = {}) {
    if (!ctx || !master || paused || muted) return
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = filterType
    filter.frequency.value = freq
    const g = ctx.createGain()
    g.gain.value = gain
    src.connect(filter)
    filter.connect(g)
    g.connect(master)
    const shot = { src, filter, gain: g }
    liveShots.add(shot)
    src.onended = () => stopShot(shot)
    const t = ctx.currentTime + when
    src.start(t)
    src.stop(t + buffer.duration + 0.05)
  }

  function pick(pool) {
    return pool[(Math.random() * pool.length) | 0]
  }

  function ensureGraph() {
    if (ctx) return
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    master = ctx.createGain()
    master.gain.value = 0.5
    master.connect(ctx.destination)

    const pink = makeNoiseBuffer(ctx, 2.5, 'pink')
    const brown = makeNoiseBuffer(ctx, 2.5, 'brown')
    const rainBuf = makeRainBuffer(ctx)
    thunderBuf = makeThunderBuffer(ctx)
    // Prebuild motif pools once — avoid allocating a new buffer every chirp.
    birdPool = Array.from({ length: 6 }, () => makeBirdBuffer(ctx))
    frogPool = Array.from({ length: 5 }, () => makeFrogBuffer(ctx))
    cicadaPool = Array.from({ length: 5 }, () => makeCicadaBuffer(ctx))
    leafPool = Array.from({ length: 6 }, () => makeLeafBuffer(ctx))
    wolfPool = Array.from({ length: 3 }, () => makeWolfBuffer(ctx))

    beds = {
      spring: layer(ctx, master, pink, { filterType: 'bandpass', freq: 1100, q: 0.55 }),
      summer: layer(ctx, master, brown, { filterType: 'lowpass', freq: 420, q: 0.45 }),
      autumn: layer(ctx, master, pink, { filterType: 'bandpass', freq: 650, q: 0.7 }),
      winter: layer(ctx, master, brown, { filterType: 'lowpass', freq: 240, q: 0.35 }),
    }

    weather = {
      // Soft rain: body + gentle mid — no harsh 4k+ sandpaper layer.
      rain: layer(ctx, master, rainBuf, { filterType: 'lowpass', freq: 2200, q: 0.6 }),
      rainSoft: layer(ctx, master, rainBuf, { filterType: 'bandpass', freq: 900, q: 0.7 }),
      snow: layer(ctx, master, pink, { filterType: 'bandpass', freq: 1400, q: 0.8 }),
      wind: layer(ctx, master, brown, { filterType: 'lowpass', freq: 320, q: 0.65 }),
      storm: layer(ctx, master, rainBuf, { filterType: 'lowpass', freq: 1100, q: 0.45 }),
      mist: layer(ctx, master, pink, { filterType: 'lowpass', freq: 450, q: 0.5 }),
      leaves: layer(ctx, master, pink, { filterType: 'bandpass', freq: 1600, q: 1.1 }),
    }
  }

  function setGain(node, value, when = 0.4) {
    if (!node || !ctx) return
    const g = node.gain
    const t = ctx.currentTime
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(Math.max(0, value), t + when)
  }

  function applyMix(fade = 0.5) {
    if (!ctx || !beds || muted || paused) return
    const night = mix.night ?? 0
    const day = Math.max(0, 1 - night * 1.05)
    const si = mix.seasonIndex | 0
    const rain = mix.rain ?? 0
    const snow = mix.snow ?? 0
    const storm = mix.storm ?? 0
    const wind = mix.wind ?? 0.3
    const mist = mix.mist ?? 0
    const leafFall = mix.leafFall ?? 0

    setGain(beds.spring.gain, si === 0 ? 0.09 * day : 0, fade)
    setGain(beds.summer.gain, si === 1 ? 0.1 * (0.55 + day * 0.45) : 0, fade)
    setGain(beds.autumn.gain, si === 2 ? 0.1 : 0, fade)
    setGain(beds.winter.gain, si === 3 ? 0.09 : 0, fade)

    // Soft rain mix — quieter highs, more body.
    setGain(weather.rain.gain, rain * 0.18 + storm * 0.1, fade)
    setGain(weather.rainSoft.gain, rain * 0.14 + storm * 0.06, fade)
    setGain(weather.snow.gain, snow * 0.11, fade)
    setGain(weather.wind.gain, Math.min(0.18, wind * 0.12 + storm * 0.06 + (si === 2 ? 0.03 : 0)), fade)
    setGain(weather.storm.gain, storm * 0.16, fade)
    setGain(weather.mist.gain, mist * 0.06, fade)
    setGain(weather.leaves.gain, si === 2 ? leafFall * 0.12 : 0, fade)

    weather.rain.filter.frequency.setTargetAtTime(1600 + rain * 500, ctx.currentTime, 0.2)
    weather.rainSoft.filter.frequency.setTargetAtTime(700 + rain * 250, ctx.currentTime, 0.2)
    weather.snow.filter.frequency.setTargetAtTime(1100 + snow * 400, ctx.currentTime, 0.2)
  }

  function silenceBeds(fade = 0.08) {
    if (!beds || !weather || !ctx) return
    for (const bed of Object.values(beds)) setGain(bed.gain, 0, fade)
    for (const layerNode of Object.values(weather)) setGain(layerNode.gain, 0, fade)
  }

  function playBird() {
    if (!ctx || !master || muted || paused) return
    if ((mix.seasonIndex | 0) !== 0 || (mix.night ?? 0) > 0.4) return
    if ((mix.rain ?? 0) > 0.45 || (mix.storm ?? 0) > 0.2) return
    oneshot(pick(birdPool), {
      gain: 0.1 + Math.random() * 0.08,
      filterType: 'bandpass',
      freq: 2200 + Math.random() * 800,
    })
  }

  function playFrog() {
    if (!ctx || !master || muted || paused) return
    // Autumn nights by the pond — not summer.
    if ((mix.seasonIndex | 0) !== 2 || (mix.night ?? 0) < 0.35) return
    if ((mix.storm ?? 0) > 0.55 || (mix.rain ?? 0) > 0.7) return
    oneshot(pick(frogPool), {
      gain: 0.14 + Math.random() * 0.1,
      filterType: 'lowpass',
      freq: 900 + Math.random() * 400,
    })
  }

  function playCicada() {
    if (!ctx || !master || muted || paused) return
    // Hot summer daytime — skip when raining / storming / night.
    if ((mix.seasonIndex | 0) !== 1 || (mix.night ?? 0) > 0.28) return
    if ((mix.rain ?? 0) > 0.2 || (mix.storm ?? 0) > 0.15) return
    oneshot(pick(cicadaPool), {
      gain: 0.09 + Math.random() * 0.07,
      filterType: 'bandpass',
      freq: 3800 + Math.random() * 900,
    })
  }

  function playLeaf() {
    if (!ctx || !master || muted || paused) return
    if ((mix.seasonIndex | 0) !== 2 || (mix.leafFall ?? 0) < 0.12) return
    oneshot(pick(leafPool), {
      gain: 0.07 + Math.random() * 0.08 * (mix.leafFall ?? 0.3),
      filterType: 'bandpass',
      freq: 1400 + Math.random() * 1200,
    })
  }

  function playWolf() {
    if (!ctx || !master || muted || paused) return
    if ((mix.seasonIndex | 0) !== 3 || (mix.night ?? 0) < 0.4) return
    oneshot(pick(wolfPool), {
      gain: 0.16 + Math.random() * 0.1,
      filterType: 'lowpass',
      freq: 1400,
    })
  }

  function playThunder() {
    if (!ctx || !master || !thunderBuf || muted || paused) return
    if ((mix.storm ?? 0) < 0.35) return
    oneshot(thunderBuf, {
      gain: 0.28 + Math.random() * 0.28,
      filterType: 'lowpass',
      freq: 550 + Math.random() * 450,
    })
  }

  function unlock() {
    ensureGraph()
    if (!ctx) return
    unlocked = true
    if (!paused && ctx.state === 'suspended') ctx.resume()
    if (!paused) applyMix(0.25)
  }

  function setMix(next = {}) {
    Object.assign(mix, next)
    if (!unlocked || paused) return
    ensureGraph()
    if (ctx?.state === 'suspended') ctx.resume()
    applyMix(0.55)
  }

  /**
   * Pause: hard-stop audio (suspend context + kill oneshots).
   * Resume: wake context and restore mix — loop layers are reused, no leak.
   */
  function setPaused(next) {
    const want = !!next
    if (want === paused) return
    paused = want
    ensureGraph()
    if (!ctx) return
    if (paused) {
      stopAllShots()
      silenceBeds(0.05)
      setGain(master, 0, 0.05)
      // Suspend stops the audio graph clock — no CPU burn while paused.
      if (ctx.state === 'running') ctx.suspend().catch(() => {})
    } else if (!muted) {
      setGain(master, 0.5, 0.08)
      ctx.resume().then(() => applyMix(0.2)).catch(() => {})
    }
  }

  function tick(dt = 1 / 60) {
    if (!unlocked || !ctx || muted || paused) return
    const si = mix.seasonIndex | 0
    const night = mix.night ?? 0

    birdTimer -= dt
    if (birdTimer <= 0) {
      if (si === 0 && night < 0.4) playBird()
      birdTimer = 1.8 + Math.random() * 3.5
    }

    frogTimer -= dt
    if (frogTimer <= 0) {
      if (si === 2 && night > 0.35) playFrog()
      frogTimer = 1.4 + Math.random() * 3.2
    }

    cicadaTimer -= dt
    if (cicadaTimer <= 0) {
      if (si === 1 && night < 0.28) playCicada()
      cicadaTimer = 0.85 + Math.random() * 1.6
    }

    leafTimer -= dt
    if (leafTimer <= 0) {
      if (si === 2 && (mix.leafFall ?? 0) > 0.12) {
        playLeaf()
        if ((mix.leafFall ?? 0) > 0.45 && Math.random() < 0.55) {
          oneshot(pick(leafPool), {
            gain: 0.05,
            filterType: 'bandpass',
            freq: 1800,
            when: 0.05 + Math.random() * 0.12,
          })
        }
      }
      leafTimer = 0.35 + Math.random() * (1.4 - Math.min(0.9, (mix.leafFall ?? 0) * 0.8))
    }

    wolfTimer -= dt
    if (wolfTimer <= 0) {
      if (si === 3 && night > 0.4) playWolf()
      wolfTimer = 10 + Math.random() * 16
    }

    nextThunder -= dt
    if (nextThunder <= 0) {
      if ((mix.storm ?? 0) > 0.4) playThunder()
      nextThunder = 5 + Math.random() * 9
    }
  }

  function setMuted(next) {
    muted = !!next
    if (!ctx || !master) return
    if (muted) {
      stopAllShots()
      silenceBeds(0.15)
      setGain(master, 0, 0.2)
    } else if (!paused) {
      setGain(master, 0.5, 0.25)
      applyMix(0.3)
    }
  }

  function dispose() {
    stopAllShots()
    try {
      if (beds) for (const bed of Object.values(beds)) bed.src.stop()
      if (weather) for (const w of Object.values(weather)) w.src.stop()
    } catch {
      /* ignore */
    }
    try {
      ctx?.close()
    } catch {
      /* ignore */
    }
    ctx = null
    beds = null
    weather = null
    birdPool = []
    frogPool = []
    cicadaPool = []
    leafPool = []
    wolfPool = []
    thunderBuf = null
    unlocked = false
    paused = false
  }

  return {
    unlock,
    setMix,
    tick,
    setMuted,
    setPaused,
    dispose,
    get unlocked() {
      return unlocked
    },
    get paused() {
      return paused
    },
    get muted() {
      return muted
    },
  }
}
