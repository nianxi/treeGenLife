import { seasonWeather } from 'threejs-tree-gen'
import { studioForDayPhase } from './studioLighting.js'

export const SEASON_NAMES = ['春', '夏', '秋', '冬']

/** Wall-clock seconds per season card (夏 / 秋 / 冬 / …). */
export const SEASON_SECONDS = 18

/**
 * Life season cards: start mid-year, end after the second autumn
 * (no trailing winter). Indices: 0春 1夏 2秋 3冬.
 */
export const SEASON_SEQUENCE = [1, 2, 3, 0, 1, 2]

/** Full life at speed 1 — age / size race on this clock. */
export const LIFE_DURATION = SEASON_SECONDS * SEASON_SEQUENCE.length

/**
 * @deprecated Kept for older call sites; prefer SEASON_SEQUENCE.length / 4.
 * Approximate year-loops covered by the life timeline.
 */
export const SEASON_LOOPS = SEASON_SEQUENCE.length / 4

/**
 * Which life-timeline card we are on (夏0 → 秋1 → 冬2 → 春3 → 夏4 → 秋5).
 */
export function seasonCardAtLife(lifeProgress) {
  const segments = SEASON_SEQUENCE.length
  const p = Math.max(0, Math.min(1, lifeProgress))
  const pos = Math.min(p * segments, segments - 1e-6)
  const card = Math.floor(pos)
  return {
    card,
    local: pos - card,
    seasonIndex: SEASON_SEQUENCE[card] ?? 2,
  }
}

/**
 * Map life progress (0→1) onto a visual yearFraction for seasonVisuals.
 * 0 = start of summer; end of life lands in late autumn (no final winter).
 */
export function yearFractionAtLife(lifeProgress) {
  const { seasonIndex, local } = seasonCardAtLife(lifeProgress)
  return (seasonIndex + local) / 4
}

/** Discrete canopy buckets — rebuild only when the bucket changes. */
export const CANOPY_STEPS = 5

export function quantizeCanopy(canopy) {
  const c = Math.max(0, Math.min(1, canopy))
  return Math.round(c * CANOPY_STEPS)
}

/**
 * Deciduous crown cover across a visual year (0→1).
 * Spring flushes gradually; autumn sheds; winter empties — no hard cuts.
 * Evergreens stay full with a slight winter thin.
 */
export function canopyCover(yearFraction, evergreen = false, lifeProgress = 0) {
  if (lifeProgress >= 0.88) return 0
  const t = ((yearFraction % 1) + 1) % 1
  if (evergreen) {
    if (t < 0.75) return 0.98
    return 0.92 - ((t - 0.75) / 0.25) * 0.08
  }
  const seasonFloat = t * 4
  const seasonIndex = Math.min(3, Math.floor(seasonFloat))
  const local = seasonFloat - seasonIndex
  const u = smoothstep(local)
  if (seasonIndex === 0) return 0.06 + u * 0.94 // spring flush
  if (seasonIndex === 1) return 1 // summer full
  if (seasonIndex === 2) return 1 - u * 0.72 // autumn shed → ~0.28
  return Math.max(0, 0.28 * (1 - u)) // winter → bare
}

export function lifeStage(progress) {
  if (progress < 0.08) return '萌芽'
  if (progress < 0.22) return '幼苗'
  if (progress < 0.45) return '青年'
  if (progress < 0.7) return '壮年'
  if (progress < 0.88) return '苍老'
  return '凋零'
}

function lerp(a, b, t) {
  return a + (b - a) * t
}

function smoothstep(t) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

function lerpHex(a, b, t) {
  const ca = parseInt(String(a).replace('#', ''), 16)
  const cb = parseInt(String(b).replace('#', ''), 16)
  const ar = (ca >> 16) & 255
  const ag = (ca >> 8) & 255
  const ab = ca & 255
  const br = (cb >> 16) & 255
  const bg = (cb >> 8) & 255
  const bb = cb & 255
  const r = Math.round(lerp(ar, br, t))
  const g = Math.round(lerp(ag, bg, t))
  const bl = Math.round(lerp(ab, bb, t))
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`
}

const SEASON_PACKS = [
  {
    // Clear spring blue — low turbidity, strong Rayleigh (not chalk haze).
    skyTurbidity: 1.8,
    skyRayleigh: 2.8,
    skyMie: 0.0035,
    elevation: 42,
    azimuth: 160,
    ground: '#4f7a3d',
    sunColor: '#fff1c8',
    sunIntensity: 2.55,
    hemiSky: '#cfe6ff',
    // Warm soil bounce — lawn green here dyes the trunk flare.
    hemiGround: '#c4a882',
    hemiIntensity: 1.25,
    fog: '#9ebfdc',
    fogNear: 38,
    fogFar: 120,
    exposure: 0.98,
    autumn: 0,
    autumnColour: '#c43e16',
    wind: 0.35,
    snowCover: 0,
  },
  {
    skyTurbidity: 1.5,
    skyRayleigh: 3.2,
    skyMie: 0.0028,
    elevation: 58,
    azimuth: 180,
    ground: '#3f6e32',
    sunColor: '#ffe3a3',
    sunIntensity: 3.2,
    hemiSky: '#b9dcff',
    hemiGround: '#c8b087',
    hemiIntensity: 1.4,
    fog: '#8eb6d8',
    fogNear: 42,
    fogFar: 130,
    exposure: 0.96,
    autumn: 0,
    autumnColour: '#c43e16',
    wind: 0.42,
    snowCover: 0,
  },
  {
    skyTurbidity: 3.2,
    skyRayleigh: 1.9,
    skyMie: 0.0045,
    elevation: 28,
    azimuth: 140,
    ground: '#7a6238',
    sunColor: '#ffc07a',
    sunIntensity: 2.1,
    hemiSky: '#f0d3a8',
    hemiGround: '#a07a4a',
    hemiIntensity: 1.1,
    fog: '#c9b896',
    fogNear: 28,
    fogFar: 95,
    exposure: 0.94,
    autumn: 0.62,
    autumnColour: '#c43e16',
    wind: 0.78,
    snowCover: 0,
  },
  {
    skyTurbidity: 3.5,
    skyRayleigh: 1.4,
    skyMie: 0.004,
    elevation: 14,
    azimuth: 200,
    // Dry dormant soil (matte taupe → charcoal via snow), not a wet black sheet.
    ground: '#4a4640',
    sunColor: '#dce7f5',
    sunIntensity: 1.35,
    hemiSky: '#c5d3e2',
    hemiGround: '#7a756c',
    hemiIntensity: 0.95,
    fog: '#b0c0d0',
    fogNear: 26,
    fogFar: 90,
    exposure: 0.9,
    autumn: 0.9,
    autumnColour: '#8a5a32',
    wind: 0.55,
    // Cover comes from falling snow weather — not a full blanket on day one.
    snowCover: 0.04,
  },
]

const NUM_KEYS = [
  'skyTurbidity',
  'skyRayleigh',
  'skyMie',
  'elevation',
  'azimuth',
  'sunIntensity',
  'hemiIntensity',
  'fogNear',
  'fogFar',
  'exposure',
  'autumn',
  'wind',
  'snowCover',
]

const COLOR_KEYS = ['ground', 'sunColor', 'hemiSky', 'hemiGround', 'fog', 'autumnColour']

function mixPacks(a, b, t) {
  const out = { ...a }
  for (const key of NUM_KEYS) out[key] = lerp(a[key] ?? 0, b[key] ?? 0, t)
  for (const key of COLOR_KEYS) out[key] = lerpHex(a[key], b[key], t)
  return out
}

/**
 * Studio Effects rows mapped into one seasonal pick:
 * Environment → Rain / Snow / Mist / Moss
 * Damage → Drought (秋) / Insects (次夏) / Storm (夏) / Fire (次秋)
 */
function wx(partial) {
  return {
    rain: 0,
    snow: 0,
    mist: 0,
    moss: 0,
    drought: 0,
    insects: 0,
    storm: 0,
    fire: 0,
    ...partial,
  }
}

/** One stable weather pick per season (does not flicker mid-season). */
function pickWeather(
  seasonIndex,
  seed = 1,
  { firstSummer = false, secondSummer = false, secondAutumn = false, riparian = false } = {},
) {
  const roll = ((Math.imul(seasonIndex + 1, 2654435761 ^ (seed | 0)) >>> 0) % 1000) / 1000
  // 冬 — always snow first: no bare white ground without flakes in the air.
  if (seasonIndex === 3) {
    // Intensity varies a little; weather type stays 落雪 so cover has a source.
    const fall = 0.72 + roll * 0.22
    return wx({ id: 'snow', label: '落雪', snow: fall, mist: 0.22 + roll * 0.12 })
  }
  // 春 — Studio Moss ~30%; otherwise shower / mist / clear without moss film.
  if (seasonIndex === 0) {
    if (roll < 0.3) return wx({ id: 'moss', label: '苔湿', mist: 0.22, moss: 0.78, rain: 0.05 })
    if (roll < 0.5) return wx({ id: 'shower', label: '春雨', rain: 0.42, mist: 0.16 })
    if (roll < 0.72) return wx({ id: 'mist', label: '薄雾', mist: 0.4 })
    return wx({ id: 'clear', label: '晴暖', mist: 0.06 })
  }
  // 夏 — first pass: dry mornings for cicadas (afternoon storm layered later);
  // second pass: storms, and Insects damage may appear.
  if (seasonIndex === 1) {
    if (firstSummer) {
      if (roll < 0.42) return wx({ id: 'clear-hot', label: '烈日', mist: 0.04 })
      if (roll < 0.68) return wx({ id: 'mist', label: '热雾', mist: 0.36 })
      if (roll < 0.84) return wx({ id: 'haze', label: '燥热', mist: 0.12, drought: 0.2 })
      return wx({ id: 'clear-hot', label: '晴热', mist: 0.05 })
    }
    if (secondSummer && roll < 0.34) {
      return wx({ id: 'insects', label: '虫蛀', insects: 0.82, mist: 0.1, drought: 0.18 })
    }
    if (roll < 0.52) return wx({ id: 'storm', label: '暴风雨', rain: 0.92, mist: 0.45, storm: 0.9 })
    if (roll < 0.68) return wx({ id: 'rain', label: '夏雨', rain: 0.62, mist: 0.32 })
    if (roll < 0.82) return wx({ id: 'mist', label: '热雾', mist: 0.42 })
    return wx({ id: 'clear-hot', label: '烈日', mist: 0.05 })
  }
  // 秋 — first pass: drought / rain / mist; second pass may add Studio Fire
  // (never on riparian / 水边 trees — wet feet don't burn).
  if (secondAutumn && !riparian && roll < 0.36) {
    return wx({ id: 'fire', label: '山火', fire: 0.78, drought: 0.55, mist: 0.14 })
  }
  if (roll < 0.32) return wx({ id: 'drought', label: '秋旱', drought: 0.85, mist: 0.08 })
  if (roll < 0.52) return wx({ id: 'rain', label: '秋雨', rain: 0.65, mist: 0.4 })
  if (roll < 0.68) return wx({ id: 'mist', label: '秋雾', mist: 0.55 })
  if (roll < 0.84) return wx({ id: 'wind', label: '落叶风', rain: 0.08, mist: 0.18, drought: 0.25 })
  return wx({ id: 'clear-cool', label: '爽晴', mist: 0.1, drought: 0.12 })
}

function applyWeatherToVisual(visual, weather, night = 0) {
  // Weather tints the atmosphere; Studio key/sky/rim stay close to recipe values.
  // Storm = ash/slate. Ordinary rain/mist = cool blue-green (spring must not look dead).
  const storm = weather.storm ?? 0
  const rain = weather.rain ?? 0
  if (storm > 0.4) {
    const heavy = Math.max(rain, storm * 0.95)
    visual.sunIntensity *= lerp(0.82, 0.55, heavy)
    visual.hemiIntensity *= lerp(1.05, 0.88, heavy)
    visual.rimPower = (visual.rimPower ?? 1) * 0.7
    visual.skyTurbidity = Math.min(2.1, 1.5 + heavy * 0.4)
    visual.skyRayleigh = Math.max(0.55, visual.skyRayleigh * 0.32)
    visual.skyMie = Math.min(visual.skyMie ?? 0.004, 0.0022)
    visual.fogNear = Math.max(16, 22 - heavy * 8)
    visual.fogFar = Math.max(52, 70 - heavy * 16)
    visual.fog = lerpHex(visual.fog, night > 0.25 ? '#101820' : '#3a4550', 0.62 + storm * 0.15)
    visual.sunColor = lerpHex(visual.sunColor, '#c5ccd4', 0.45 + storm * 0.2)
    visual.hemiSky = lerpHex(visual.hemiSky, '#6a7582', 0.55)
    visual.exposure *= 0.72
    visual.wind += 0.2 + heavy * 0.15 + storm * 0.55
  } else if (rain > 0.25) {
    visual.sunIntensity *= lerp(0.92, 0.74, rain)
    visual.hemiIntensity *= lerp(1.04, 0.95, rain)
    visual.rimPower = (visual.rimPower ?? 1) * 0.92
    visual.skyTurbidity = Math.min(2.0, 1.45 + rain * 0.25)
    visual.skyRayleigh = Math.max(1.35, visual.skyRayleigh * 0.78)
    visual.fogNear = Math.max(22, 32 - rain * 8)
    visual.fogFar = Math.max(78, 110 - rain * 22)
    visual.fog = lerpHex(visual.fog, night > 0.25 ? '#152432' : '#6e96b4', 0.32 + rain * 0.18)
    visual.sunColor = lerpHex(visual.sunColor, '#e2eaf2', 0.22)
    visual.hemiSky = lerpHex(visual.hemiSky, '#a8c4dc', 0.28)
    visual.exposure *= 0.92
    visual.wind += 0.12 + rain * 0.12
  }
  if (weather.mist > 0.3 && storm < 0.4) {
    const m = weather.mist
    visual.fogNear = Math.max(18, Math.min(visual.fogNear, 20 + (1 - m) * 14))
    visual.fogFar = Math.max(62, Math.min(visual.fogFar, 70 + (1 - m) * 36))
    visual.sunIntensity *= 0.92
    visual.fog = lerpHex(visual.fog, night > 0.25 ? '#161e28' : '#8aa8bc', 0.28 + m * 0.18)
    visual.hemiSky = lerpHex(visual.hemiSky || '#cfe6ff', '#b6d0e4', 0.2)
    visual.skyTurbidity = Math.min(visual.skyTurbidity, 1.9)
    visual.skyRayleigh = Math.max(1.4, Math.min(visual.skyRayleigh, 2.0))
    visual.exposure *= 0.94
  }
  if (weather.snow > 0.12) {
    visual.sunIntensity *= 0.85
    visual.hemiIntensity *= 0.95
    visual.fog = lerpHex(visual.fog, night > 0.25 ? '#0a1018' : '#8aa0b4', 0.35)
    // Ground white tracks how hard it is snowing — light flurries ≠ full cover.
    const fall = weather.snow
    visual.snowCover = Math.max(
      visual.snowCover ?? 0,
      fall < 0.35 ? fall * 0.22 : 0.12 + (fall - 0.35) * 0.85,
    )
    visual.exposure *= 0.9
    visual.skyTurbidity = Math.min(visual.skyTurbidity, night > 0.25 ? 2.0 : 2.3)
    visual.skyRayleigh = Math.max(visual.skyRayleigh, 1.6)
  }
  // Studio Environment: Moss — cool damp ground / bark read.
  if ((weather.moss ?? 0) > 0.25) {
    const m = weather.moss
    visual.ground = lerpHex(visual.ground || '#6a8f4e', '#3d6a42', 0.35 + m * 0.4)
    visual.hemiGround = lerpHex(visual.hemiGround || '#c4a882', '#6a8a58', 0.25 + m * 0.35)
    visual.fog = lerpHex(visual.fog, '#6a8570', 0.18 * m)
    visual.mist = Math.max(visual.mist ?? 0, m * 0.25)
  }
  // Studio Damage: Drought — dusty dry air, thin haze, warm ground.
  if ((weather.drought ?? 0) > 0.25) {
    const d = weather.drought
    visual.sunIntensity *= 1.05
    visual.hemiIntensity *= 0.92
    visual.exposure = Math.min(1.02, visual.exposure * (1.02 + d * 0.06))
    visual.fog = lerpHex(visual.fog, '#c4a878', 0.35 + d * 0.25)
    visual.fogNear = Math.max(22, visual.fogNear)
    visual.fogFar = Math.min(95, visual.fogFar + d * 20)
    visual.ground = lerpHex(visual.ground || '#7a6238', '#a88858', 0.4 + d * 0.35)
    visual.hemiGround = lerpHex(visual.hemiGround || '#c4a882', '#d2b07a', 0.4)
    visual.skyTurbidity = Math.min(2.4, visual.skyTurbidity + d * 0.35)
    visual.wind += 0.15 * d
    visual.snowCover = Math.min(visual.snowCover, 0.05)
    // Autumn-only litter — summer drought must not spawn falling leaves.
    if ((visual.seasonIndex ?? -1) === 2) {
      visual.leafFall = Math.max(visual.leafFall ?? 0, d * 0.35)
    }
  }
  // Studio Damage: Insects — slight haze, lively air (particles carry the look).
  if ((weather.insects ?? 0) > 0.3) {
    visual.wind += 0.08
    visual.hemiSky = lerpHex(visual.hemiSky, '#dce8c8', 0.12)
  }
  // Studio Damage: Fire (rare dry lightning / ember air).
  if ((weather.fire ?? 0) > 0.3) {
    const f = weather.fire
    visual.fog = lerpHex(visual.fog, '#6a4030', 0.25 + f * 0.2)
    visual.sunColor = lerpHex(visual.sunColor, '#ffb070', 0.35)
    visual.exposure *= 0.9
    visual.wind += 0.2 * f
  }
  if (weather.id === 'clear-hot' && night < 0.15) {
    visual.elevation = Math.min(46, Math.max(visual.elevation, 40))
    visual.exposure = Math.min(visual.exposure, 0.96)
  }
  return visual
}

/**
 * Day arc keyed to TreeGen Studio presets: Daylight → Sunset → Dark.
 * Shadow azimuth is a pure east→west solar sweep (~180°), independent of
 * Studio's fixed key angle (that was collapsing travel into a ~90° wobble).
 * Sky elevation can drop below the horizon while the key light stays studio-high.
 */
/**
 * Mist only in 清晨 / 黄昏 / 夜晚 — never through 正午 or 下午.
 * Soft edges so fog does not pop when the clock crosses midday.
 */
function mistAllowance(dayPhase) {
  const p = ((dayPhase % 1) + 1) % 1
  if (p < 0.14) return 1
  if (p < 0.2) return 1 - smoothstep((p - 0.14) / 0.06)
  if (p < 0.5) return 0
  if (p < 0.56) return smoothstep((p - 0.5) / 0.06)
  return 1
}

/** Zero / retarget mist weather during bright hours. */
function applyMistWindow(weather, dayPhase, dayLabel) {
  const gate = mistAllowance(dayPhase)
  const next = { ...weather, mist: (weather.mist ?? 0) * gate }
  // Dedicated mist days become clear while the sun is high.
  if (gate < 0.15 && (weather.id === 'mist' || weather.label === '薄雾' || weather.label === '热雾' || weather.label === '秋雾' || weather.label === '冬雾')) {
    next.id = 'clear-bright'
    next.label = dayLabel === '下午' ? '晴朗' : '日晴'
    next.mist = Math.min(next.mist, 0.04)
  }
  return next
}

/**
 * First summer: keep mornings clear for cicadas, then open a storm window
 * through 下午 (and early dusk) so 暴雨 can roll in after noon.
 */
function applyFirstSummerAfternoonStorm(weather, dayPhase, seed = 1) {
  const p = ((dayPhase % 1) + 1) % 1
  // Soft ramp: late 正午 → 下午 peak → fade into 黄昏.
  let gate = 0
  if (p >= 0.34 && p < 0.4) gate = smoothstep((p - 0.34) / 0.06)
  else if (p >= 0.4 && p < 0.52) gate = 1
  else if (p >= 0.52 && p < 0.62) gate = 1 - smoothstep((p - 0.52) / 0.1)
  if (gate < 0.04) return weather

  // Most first-summer days get an afternoon storm; a few stay dry.
  const roll = ((Math.imul((seed | 0) ^ 0x51a3, 2654435761) >>> 0) % 1000) / 1000
  if (roll > 0.78) return weather

  return {
    ...weather,
    id: 'storm',
    label: '午后暴雨',
    rain: Math.max(weather.rain ?? 0, 0.88 * gate),
    mist: Math.max(weather.mist ?? 0, 0.42 * gate),
    storm: Math.max(weather.storm ?? 0, 0.9 * gate),
  }
}

function dayCycle(localInSeason) {
  const p = ((localInSeason % 1) + 1) % 1
  const { studio, night, label } = studioForDayPhase(p)
  // Three.js spherical theta: 0=+Z, 90°=+X (east), 180°=-Z (south), 270°=-X (west).
  // Daylight: full 180° east→west. Night: hold in the west — never wrap back
  // through south (that caused the dawn "whip" when lerped toward east).
  const rise = 0.04
  const set = 0.7
  let azimuth
  if (p < rise) {
    azimuth = 90
  } else if (p <= set) {
    const u = smoothstep((p - rise) / (set - rise))
    azimuth = lerp(90, 270, u)
  } else {
    azimuth = 270
  }
  // Cap noon elevation — Three.js Sky blows to chalk white past ~50°.
  let skyElevation = studio.elevation
  if (p < 0.18) skyElevation = lerp(-6, 34, p / 0.18)
  else if (p < 0.48) skyElevation = lerp(34, 44, (p - 0.18) / 0.3)
  else if (p < 0.68) skyElevation = lerp(44, 10, (p - 0.48) / 0.2)
  else skyElevation = lerp(8, -18, (p - 0.68) / 0.32)
  return {
    elevation: skyElevation,
    lightElevation: studio.elevation,
    azimuth,
    night,
    label,
    phase: p,
    studio,
  }
}

/**
 * yearFraction 0→1 = one visual year. Neighbouring seasons crossfade
 * in the last quarter so the sky does not hard-cut.
 * Each season also runs a full day→night arc.
 */
export function seasonVisuals(
  yearFraction,
  lifeProgress,
  seed = 1,
  evergreen = false,
  riparian = false,
) {
  const t = ((yearFraction % 1) + 1) % 1
  const seasonFloat = t * 4
  const seasonIndex = Math.min(3, Math.floor(seasonFloat))
  const nextIndex = (seasonIndex + 1) % 4
  const local = seasonFloat - seasonIndex
  // Hold most of the season, then ease into the next.
  const blend = smoothstep((local - 0.72) / 0.28)
  const { card: seasonCard } = seasonCardAtLife(lifeProgress)
  // Cards: 0首夏 1首秋 2冬 3春 4次夏 5次秋.
  const firstSummer = seasonIndex === 1 && seasonCard === 0
  const secondSummer = seasonIndex === 1 && seasonCard === 4
  const firstAutumn = seasonIndex === 2 && seasonCard === 1
  const secondAutumn = seasonIndex === 2 && seasonCard === 5
  const wetFeet = !!riparian

  const base = mixPacks(SEASON_PACKS[seasonIndex], SEASON_PACKS[nextIndex], blend)
  const dayOfYear = Math.max(1, Math.min(365, Math.round(t * 364) + 1))
  const { frost, litter } = seasonWeather(dayOfYear)
  const frailty = Math.max(0, (lifeProgress - 0.72) / 0.28)
  const day = dayCycle(local)
  let weather = applyMistWindow(
    pickWeather(seasonIndex, seed, {
      firstSummer,
      secondSummer,
      secondAutumn,
      riparian: wetFeet,
    }),
    day.phase,
    day.label,
  )
  if (firstSummer) {
    weather = applyFirstSummerAfternoonStorm(weather, day.phase, seed)
  }
  // Spring Moss is a daytime film only — never keep it through night.
  if (seasonIndex === 0 && day.night > 0.28 && (weather.moss ?? 0) > 0) {
    weather = { ...weather, moss: 0 }
  }
  const canopy = canopyCover(t, evergreen, lifeProgress)
  const canopyStep = quantizeCanopy(canopy)

  // Litter only in autumn / early winter — summer storm must not shed orange leaves.
  let leafFall = 0
  if (!evergreen && lifeProgress < 0.88) {
    if (seasonIndex === 2) {
      leafFall = Math.min(1, Math.pow(local, 0.65) * (0.35 + (1 - canopy) * 0.75) + litter * 0.2)
      if (weather.storm > 0.4) leafFall = Math.max(leafFall, 0.35 + weather.storm * 0.4)
      if (weather.drought > 0.5) leafFall = Math.max(leafFall, weather.drought * 0.4)
    } else if (seasonIndex === 3 && canopy > 0.04) {
      leafFall = Math.min(0.55, canopy * 0.55 * (1 - local * 0.7))
    }
  }

  // Winter: flakes first, then the blanket — cover eases up with season-local time.
  if (seasonIndex === 3) {
    const fall = weather.snow ?? 0.8
    // Early winter: light dusting under active snow. Later: settled pack.
    const early = 1 - smoothstep(local / 0.28)
    const build = smoothstep((local - 0.08) / 0.55)
    base.snowCover = Math.min(
      0.96,
      fall * 0.12 * early + (0.22 + fall * 0.35) * build + local * 0.28,
    )
  } else if (nextIndex === 3 && blend > 0.01) {
    // Approaching winter: only a whisper of frost while autumn still holds.
    base.snowCover = 0.04 * blend
  }

  let visual = {
    ...base,
    seasonIndex,
    seasonName: SEASON_NAMES[seasonIndex],
    seasonLocal: local,
    seasonCard,
    firstSummer,
    secondSummer,
    firstAutumn,
    secondAutumn,
    riparian: wetFeet,
    dayOfYear,
    weather,
    frost,
    dayLabel: day.label,
    dayPhase: day.phase,
    night: day.night,
    canopy,
    canopyStep,
    leafFall: seasonIndex === 1 ? 0 : leafFall,
  }

  const studio = day.studio
  // Sky dome follows sky elevation; tree lights follow Studio recipes.
  visual.elevation = day.elevation
  visual.lightElevation = day.lightElevation
  visual.azimuth = day.azimuth
  visual.studio = studio
  visual.sunIntensity = studio.power
  visual.hemiIntensity = studio.sky
  visual.bounce = studio.bounce
  visual.rimPower = studio.rimPower
  visual.sunColor = studio.sunColor
  visual.hemiSky = studio.hemiSky
  visual.hemiGround = studio.hemiGround
  visual.rimColor = studio.rimColor
  visual.exposure = studio.exposure
  visual.warm = studio.warm

  if (day.label === '黄昏' || studio.warm) {
    visual.fog = lerpHex(visual.fog, '#c48458', 0.28)
    // Warm dusk without chalk — turbidity 4+ washes the dome white.
    visual.skyTurbidity = Math.min(2.6, Math.max(visual.skyTurbidity, 2.1))
    visual.skyRayleigh = Math.max(1.5, Math.min(visual.skyRayleigh, 2.2))
  }
  if (day.night > 0.2) {
    // Dark backdrop only — keep Studio tree lights (see studioLighting DARK).
    visual.fog = lerpHex(visual.fog, '#0a0e16', 0.55 + day.night * 0.4)
    visual.skyTurbidity = Math.max(1.1, visual.skyTurbidity * (1 - day.night * 0.55))
    visual.skyRayleigh = Math.max(0.18, visual.skyRayleigh * (1 - day.night * 0.7))
    visual.skyMie = Math.min(visual.skyMie, 0.0025)
    visual.fogNear = Math.max(26, visual.fogNear + day.night * 8)
    visual.fogFar = Math.max(72, visual.fogFar)
  }

  visual = applyWeatherToVisual(visual, weather, day.night)

  if (frailty > 0) {
    visual.sunIntensity *= 1 - frailty * 0.18
    visual.hemiIntensity *= 1 - frailty * 0.12
    visual.autumn = Math.min(1, (visual.autumn || 0) + frailty * 0.5)
    visual.exposure *= 1 - frailty * 0.08
    if (seasonIndex !== 1) {
      visual.leafFall = Math.min(1, (visual.leafFall || 0) + frailty * 0.35)
    }
  }
  // Hard rule: summer never shows falling-leaf litter.
  if (seasonIndex === 1) visual.leafFall = 0

  // Autumn colour ramps with shedding; fades once the crown is nearly empty.
  if (seasonIndex === 2 && lifeProgress < 0.88) {
    visual.autumn = Math.max(visual.autumn || 0, 0.35 + local * 0.55)
    if (canopy < 0.2) visual.autumn *= canopy / 0.2
  }

  // Life's end: no hanging leaves — only a bare trunk; stop canopy litter.
  if (lifeProgress >= 0.88) {
    visual.autumn = 0
    visual.leafFall = 0
    visual.canopy = 0
    visual.canopyStep = 0
  }

  return visual
}

/** Continuously blend two live visual targets (for frame-to-frame smoothing). */
export function blendVisuals(from, to, t) {
  if (!from) return { ...to }
  if (!to) return { ...from }
  const out = mixPacks(from, to, t)
  out.seasonIndex = to.seasonIndex
  out.seasonName = to.seasonName
  out.dayOfYear = to.dayOfYear
  out.weather = t < 0.5 ? from.weather : to.weather
  out.frost = to.frost
  return out
}

export const YEAR_DURATION = LIFE_DURATION
