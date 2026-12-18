import { simulateGrowth, speciesCatalog, presets } from 'threejs-tree-gen'
import { SPECIES_ZH } from './speciesZh.js'

/** Tree species from threejs-tree-gen (hundreds) — used by the Random button. */
const CATALOG_TREES = speciesCatalog.filter((s) => s.isTree)

/**
 * On-screen adult height ceiling (meters).
 * Must stay frameable under OrbitControls.maxDistance (~48) with room to spare.
 */
export const DISPLAY_HEIGHT_MAX = 16
export const DISPLAY_HEIGHT_MIN = 4

export function clampDisplayHeight(meters) {
  const h = Number(meters)
  if (!Number.isFinite(h)) return 10
  return Math.max(DISPLAY_HEIGHT_MIN, Math.min(DISPLAY_HEIGHT_MAX, h))
}

/** Habitat tags from threejs-tree-gen that unlock the shoreline pond. */
const RIPARIAN_TAGS = new Set([
  'riparian',
  'wetland',
  'floodplain',
  'swamp',
  'mangrove',
  'bog',
  'riverbank',
  'estuarine',
  'intertidal',
  'gallery-forest',
  'pneumatophores',
  'tidal',
])

/**
 * Trees that prefer wet feet — unlock a shoreline pond + lakeside flora.
 * Uses catalog habitat tags when present; name / Latin fallbacks for imports.
 */
export function isRiparianSpecies(species = '', tags = [], botanicalName = '') {
  const list = Array.isArray(tags) ? tags : []
  if (list.some((t) => RIPARIAN_TAGS.has(String(t)))) return true
  // Soft habitat tags — skip when the catalog also marks dry / desert / dunes.
  if (list.includes('river') || list.includes('stream') || list.includes('wet')) {
    if (!list.some((t) => t === 'dry' || t === 'desert' || t === 'dunes')) return true
  }
  const blob = `${species} ${botanicalName || ''} ${list.join(' ')}`
  return /willow|poplar|alder|mangrove|tupelo|cottonwood|sallow|osier|\bsalix\b|\bpopulus\b|\balnus\b|\bnyssa\b|taxodium|bald cypress|pond cypress|river birch|river red gum|dawn redwood|black gum|water oak|swamp white|swamp oak|buttonwood|buttonbush|creek|bayou|marsh|floodplain|riparian|垂柳|旱柳|杞柳|柳树|\b柳\b|水杉|红树|赤杨|白杨|黑杨|钻天杨|落羽杉|池杉|水松|沼生/i.test(
    blob,
  )
}

/** Resolve whether a playable seed should get the shoreline pond. */
export function seedIsRiparian(seed) {
  if (!seed) return false
  if (seed.riparian === true) return true
  return isRiparianSpecies(seed.species, seed.tags, seed.botanicalName)
}

/** Habitat tags that unlock highland / alpine ground sculpting. */
const ALPINE_TAGS = new Set([
  'highland',
  'alpine',
  'subalpine',
  'montane',
  'mountain',
  'mountain-forest',
  'treeline',
  'andes',
  'southern-andes',
])

/**
 * High-elevation trees — switch the yard to a ridged mountain terrace.
 * Catalog habitat tags first; name / Latin fallbacks for imports.
 */
export function isAlpineSpecies(species = '', tags = [], botanicalName = '') {
  const list = Array.isArray(tags) ? tags : []
  if (list.some((t) => ALPINE_TAGS.has(String(t)))) return true
  const blob = `${species} ${botanicalName || ''} ${list.join(' ')}`
  return /polylepis|alpine|subalpine|treeline|highland|montane|bristlecone|timberline|纸皮树|高山|亚高山|树线/i.test(
    blob,
  )
}

export function seedIsAlpine(seed) {
  if (!seed) return false
  if (seed.alpine === true) return true
  return isAlpineSpecies(seed.species, seed.tags, seed.botanicalName)
}

function hasCJK(text) {
  return /[\u3400-\u9fff]/.test(String(text || ''))
}

function lookupZh(species) {
  if (!species) return ''
  return SPECIES_ZH[species] || ''
}

/**
 * Resolve Chinese + English labels for the HUD name tag.
 * Chinese on top, English common name underneath.
 */
export function resolveTreeNames(seed) {
  if (!seed) return { zh: '', en: '' }
  const en = seed.nameEn || seed.species || (!hasCJK(seed.name) ? seed.name : '') || ''
  const zh =
    seed.nameZh ||
    (hasCJK(seed.name) ? seed.name : '') ||
    lookupZh(en) ||
    lookupZh(seed.species) ||
    en ||
    seed.name ||
    '未知树种'
  const secondary = en && en !== zh ? en : seed.botanicalName || ''
  return { zh, en: secondary }
}

/** Six adoptable seeds shown at launch. One is Christmas-themed. */

/**
 * lifeSpan ≈ typical natural / garden lifespan (years), not urban street minima.
 * Wall-clock life is always LIFE_DURATION; only the HUD year counter scales.
 * Refs: CFS urban averages, landscape guides — oaks/ginkgo take the long end.
 */
export const STARTER_SEEDS = [
  {
    id: 'christmas',
    name: '大冷杉',
    nameZh: '大冷杉',
    nameEn: 'Grand Fir',
    species: 'Grand Fir',
    botanicalName: 'Abies grandis',
    catalogId: 792,
    seed: 792,
    blurb: '北美太平洋沿岸冷杉，针叶平展、树冠高耸。良好立地可活两三百年，冬夜会挂上节日灯串。',
    badge: '圣诞限定',
    labels: ['圣诞限定', '常绿'],
    tint: '#e4eef7',
    lifeSpan: 250,
    adultHeight: 15,
    evergreen: true,
    christmas: true,
    tags: ['conifer', 'evergreen', 'forest', 'temperate', 'north-america'],
  },
  {
    id: 'polylepis',
    name: '网脉纸皮树',
    nameZh: '网脉纸皮树',
    nameEn: 'Polylepis reticulata',
    species: 'Polylepis reticulata',
    botanicalName: 'Polylepis reticulata',
    catalogId: 1357,
    seed: 1357,
    blurb: '安第斯高山树线树种。肉桂色卷皮层层剥落，弯曲树干托起灰绿小叶，一生都在风里拧着长。',
    badge: '高山',
    labels: ['高山', '树线'],
    tint: '#efe4d8',
    lifeSpan: 120,
    adultHeight: 5,
    evergreen: true,
    christmas: false,
    alpine: true,
    tags: ['highland', 'treeline', 'forest', 'south-america', 'ecuador'],
  },
  {
    id: 'willow',
    name: '垂柳',
    nameZh: '垂柳',
    nameEn: 'Weeping Willow',
    species: 'Weeping Willow',
    botanicalName: 'Salix babylonica',
    catalogId: 8,
    seed: 447,
    blurb: '生长快、寿命短，常见约半个世纪。枝条垂落如帘，看它从细苗抽成一片绿雨。',
    badge: '水边',
    labels: ['水边', '速生'],
    tint: '#e4f0ea',
    lifeSpan: 50,
    adultHeight: 12,
    evergreen: false,
    christmas: false,
    riparian: true,
  },
  {
    id: 'ginkgo',
    name: '银杏',
    nameZh: '银杏',
    nameEn: 'Ginkgo',
    species: 'Ginkgo',
    botanicalName: 'Ginkgo biloba',
    catalogId: 18,
    seed: 960,
    blurb: '活化石，千年古树并不罕见。扇叶落成金地毯，漫长岁月里轮廓依旧分明。',
    badge: '金色',
    labels: ['金色', '长寿'],
    tint: '#f4edd8',
    lifeSpan: 1000,
    adultHeight: 14,
    evergreen: false,
    christmas: false,
  },
  {
    id: 'oak',
    name: '英格兰橡树',
    nameZh: '英格兰橡树',
    nameEn: 'English Oak',
    species: 'English Oak',
    botanicalName: 'Quercus robur',
    catalogId: 0,
    seed: 334,
    blurb: '稳健的落叶长寿树，野外常可活数百年。适合看完整的春绿秋金与年轮变粗。',
    badge: '长寿',
    labels: ['长寿', '落叶'],
    tint: '#e7efdf',
    lifeSpan: 500,
    adultHeight: 11,
    evergreen: false,
    christmas: false,
  },
  {
    id: 'cherry',
    name: '染井吉野樱',
    nameZh: '染井吉野樱',
    nameEn: 'Japanese Cherry',
    species: 'Japanese Cherry',
    botanicalName: 'Prunus × yedoensis',
    catalogId: 1047,
    seed: 521,
    blurb: '观赏樱寿命偏短，约二三十年。短暂而盛大的花季，然后把一年交给绿叶与风。',
    badge: '花季',
    labels: ['花季', '短寿'],
    tint: '#f7e9ef',
    lifeSpan: 30,
    adultHeight: 8,
    evergreen: false,
    christmas: false,
  },
]

/** threejs-tree-gen growth.age is integer in [1, 500] — higher throws RangeError. */
export const TREEGEN_MAX_AGE = 500

/**
 * Fold calendar years into TreeGen's age cap.
 * lifeSpan 1000 → ×1/2, 2000 → ×1/4; short lives stay 1:1.
 */
export function treeGenAgeScale(lifeSpan) {
  const span = Math.max(1, lifeSpan || 1)
  return Math.min(1, TREEGEN_MAX_AGE / span)
}

/** Calendar / HUD years → TreeGen growth.age (≤ 500). */
export function toTreeGenAge(calendarYears, lifeSpan) {
  const scaled = Math.max(1, calendarYears) * treeGenAgeScale(lifeSpan)
  return Math.max(1, Math.min(TREEGEN_MAX_AGE, scaled))
}

/**
 * Wall-clock 0→1 → calendar year fraction 0→1.
 * Long-lived species ease in: early ~10% of years crawl, the finale rushes.
 * Short lives stay closer to linear so a 30-year cherry does not feel stuck.
 */
export function yearFractionFromWall(wallProgress, lifeSpan) {
  const u = Math.max(0, Math.min(1, wallProgress))
  const span = Math.max(20, lifeSpan || 100)
  // cherry~30 → ~1.15; maple~100 → ~1.55; oak/ginkgo → ~2.2
  const k = 1.12 + Math.min(1.1, Math.log10(span / 28) * 0.9)
  return Math.pow(u, Math.max(1.05, k))
}

/** HUD / story years from wall-clock progress (can exceed TreeGen's mesh cap). */
export function calendarYearsAtWall(wallProgress, lifeSpan) {
  const span = Math.max(1, lifeSpan || 1)
  return Math.max(1, yearFractionFromWall(wallProgress, span) * span)
}

/** Inverse of yearFractionFromWall — scrub the life bar back onto wall-clock. */
export function wallFromYearFraction(yearFraction, lifeSpan) {
  const u = Math.max(0, Math.min(1, yearFraction))
  const span = Math.max(20, lifeSpan || 100)
  const k = 1.12 + Math.min(1.1, Math.log10(span / 28) * 0.9)
  const power = Math.max(1.05, k)
  return Math.pow(u, 1 / power)
}

/**
 * Continuous TreeGen age for height / mesh pacing (no rounding).
 * Uses lifeSpan fold so a 1000-year ginkgo still fills 1…500 across its life.
 */
export function continuousGrowthAge(lifeProgress, lifeSpan) {
  const t = Math.max(0, Math.min(1, lifeProgress))
  const calendar = Math.max(1, t * lifeSpan)
  let age = toTreeGenAge(calendar, lifeSpan)
  if (t >= 0.72) {
    // Finale: ease toward the scaled veteran end (still ≤ 500).
    const end = toTreeGenAge(lifeSpan, lifeSpan)
    const u = (t - 0.72) / 0.28
    const eased = u * u * (3 - 2 * u)
    age = age + (end - age) * eased
  }
  return Math.max(1, Math.min(TREEGEN_MAX_AGE, age))
}

/**
 * Map life progress 0–1 onto TreeGen growth.age (integer for mesh recipes).
 */
export function growthAgeForLife(lifeProgress, lifeSpan) {
  return Math.max(1, Math.min(TREEGEN_MAX_AGE, Math.round(continuousGrowthAge(lifeProgress, lifeSpan))))
}

function catalogEvergreen(entry) {
  const tags = entry.tags || []
  const blob = `${entry.name} ${entry.botanicalName || ''} ${tags.join(' ')}`
  return (
    tags.includes('evergreen') ||
    entry.shape === 'needle' ||
    /spruce|fir|pine|cedar|yew|cypress|hemlock|juniper|云杉|冷杉|松|柏/i.test(blob)
  )
}

function catalogLifeSpan(entry, height) {
  const tags = entry.tags || []
  const name = entry.name || ''
  let years = Math.round(36 + height * 11)
  if (/oak|ginkgo|sequoia|redwood|yew|cedar|橄榄|银杏|橡/i.test(name)) years *= 2.2
  if (/cherry|peach|plum|willow|poplar|birch|樱|柳|杨|桃/i.test(name)) years *= 0.55
  if (tags.includes('tropical') || tags.includes('palm')) years *= 0.75
  if (catalogEvergreen(entry)) years *= 1.15
  return Math.max(25, Math.min(800, Math.round(years)))
}

/**
 * Build a playable seed from a threejs-tree-gen catalog row.
 * Preset colours / form come from the library; growth.seed is freshly rolled for variety.
 */
export function seedFromCatalogEntry(entry) {
  if (!entry?.name) throw new Error('图鉴里没有这棵树')
  const species = entry.name
  const preset = presets[species] || {}
  const rawHeight = Number(preset.height) || entry.height || 10
  const height = clampDisplayHeight(rawHeight)
  const roll = (Math.random() * 9000 + 100) | 0
  const baseSeed = Number.isFinite(preset.seed) ? preset.seed : 1
  const seed = ((baseSeed * 9973) ^ roll) % 10000
  const evergreen = catalogEvergreen(entry)
  const lifeSpan = catalogLifeSpan(entry, rawHeight)
  const latin = entry.botanicalName ? `（${entry.botanicalName}）` : ''
  const nameZh = lookupZh(species) || species
  const nameEn = species

  return {
    id: `catalog-${entry.id ?? species}-${seed}`,
    name: nameZh,
    nameZh,
    nameEn,
    species,
    botanicalName: entry.botanicalName || '',
    seed,
    blurb: `从图鉴随机抽到的「${nameZh || species}」${latin}。库里还有 ${CATALOG_TREES.length} 种树可遇。`,
    badge: '随机',
    tint: evergreen ? '#e4eef7' : '#efe8dc',
    lifeSpan,
    adultHeight: height,
    evergreen,
    christmas: evergreen && /spruce|fir|pine|云杉|冷杉|松/i.test(species),
    tags: entry.tags || [],
    riparian: isRiparianSpecies(species, entry.tags, entry.botanicalName),
    alpine: isAlpineSpecies(species, entry.tags, entry.botanicalName),
    catalog: true,
  }
}

/** Pick one of the hundreds of tree species in threejs-tree-gen. */
export function randomCatalogSeed() {
  if (!CATALOG_TREES.length) throw new Error('图鉴为空')
  const entry = CATALOG_TREES[(Math.random() * CATALOG_TREES.length) | 0]
  return seedFromCatalogEntry(entry)
}

export function catalogTreeCount() {
  return CATALOG_TREES.length
}

/** All catalog trees sorted by Chinese (or English) name for the pick browser. */
export function listCatalogTrees() {
  return [...CATALOG_TREES].sort((a, b) => {
    const an = lookupZh(a.name) || a.name || ''
    const bn = lookupZh(b.name) || b.name || ''
    return an.localeCompare(bn, 'zh')
  })
}

const CATALOG_TYPE_ZH = {
  Broadleaf: '阔叶',
  Conifer: '针叶',
  Palm: '棕榈',
  Flowering: '开花',
}

/** Terrain / habitat keys — first catalog card tag prefers these. */
const CATALOG_TERRAIN_KEYS = [
  'highland',
  'alpine',
  'subalpine',
  'treeline',
  'montane',
  'mountain',
  'riparian',
  'wetland',
  'floodplain',
  'swamp',
  'mangrove',
  'coastal',
  'rainforest',
  'desert',
  'savanna',
  'prairie',
  'boreal',
  'temperate',
  'tropical',
  'woodland',
  'forest',
]

const CATALOG_TAG_ZH = {
  evergreen: '常绿',
  deciduous: '落叶',
  highland: '高山',
  alpine: '高山',
  subalpine: '亚高山',
  montane: '山地',
  mountain: '山地',
  treeline: '树线',
  riparian: '水边',
  wetland: '湿地',
  floodplain: '洪泛',
  swamp: '沼泽',
  mangrove: '红树',
  temperate: '温带',
  tropical: '热带',
  boreal: '寒带',
  coastal: '海岸',
  woodland: '林地',
  forest: '森林',
  desert: '荒漠',
  savanna: '稀树草原',
  prairie: '草原',
  rainforest: '雨林',
  spreading: '开展',
  conical: '尖塔',
  drooping: '垂枝',
  columnar: '柱形',
  twisted: '扭曲',
  flowering: '开花',
  silver: '银灰',
  autumn: '秋色',
}

/**
 * Two short Chinese labels for catalog pick cards.
 * First tag is terrain/habitat; second is type or leaf habit.
 */
export function catalogCardLabels(entry) {
  const labels = []
  const push = (text) => {
    if (!text || labels.includes(text) || labels.length >= 2) return
    labels.push(text)
  }

  const traits = Array.isArray(entry?.traits) ? entry.traits : []
  const habitats = Array.isArray(entry?.habitats) ? entry.habitats : []
  const tags = Array.isArray(entry?.tags) ? entry.tags : []
  const pool = new Set([...habitats, ...tags, ...traits].map((k) => String(k)))

  // 1) Terrain first — walk priority list so highland beats generic forest.
  for (const key of CATALOG_TERRAIN_KEYS) {
    if (pool.has(key)) {
      push(CATALOG_TAG_ZH[key])
      if (labels.length) break
    }
  }
  if (!labels.length) push('平地')

  // 2) Type / habit second.
  push(CATALOG_TYPE_ZH[entry?.type])
  for (const key of ['evergreen', 'deciduous', ...traits, ...tags]) {
    if (CATALOG_TERRAIN_KEYS.includes(String(key))) continue
    push(CATALOG_TAG_ZH[String(key)])
  }

  if (labels.length < 2 && entry?.evergreen) push('常绿')
  if (labels.length < 2) push('乔木')
  return labels.slice(0, 2)
}

export function seedFromRecipe(json, fileName = '自定义树') {
  const recipe = typeof json === 'string' ? JSON.parse(json) : json
  if (!recipe || typeof recipe !== 'object') {
    throw new Error('无法读取配方文件')
  }
  if (recipe.pool || recipe.count || Array.isArray(recipe.species)) {
    throw new Error('这是林分配方。请导出单棵植物的 recipe JSON。')
  }

  const species = recipe.species || recipe.name
  if (!species || typeof species !== 'string') {
    throw new Error('配方里缺少 species，确认是从工作台 Save JSON 导出的植物。')
  }

  const base = { ...recipe }
  delete base.growth
  if (base.detail !== 'balanced' && base.detail !== 'closeup') {
    delete base.detail
  }
  if (base.resolution != null && (base.resolution < 64 || base.resolution > 128)) {
    base.resolution = 128
  }

  const lifeSpan = Math.max(
    40,
    Math.min(220, Math.round((recipe.height || 12) * 8 + (recipe.growth?.age || 35))),
  )

  const label =
    recipe.label ||
    recipe.title ||
    fileName.replace(/\.json$/i, '') ||
    species

  const evergreen = /spruce|fir|pine|cedar|yew|云杉|冷杉|松|柏/i.test(`${label} ${species}`)

  const catalogHit = CATALOG_TREES.find((t) => t.name === species)
  const nameZh = hasCJK(label) ? label : lookupZh(species) || lookupZh(label) || label
  const nameEn = !hasCJK(species) ? species : catalogHit?.name || species
  const botanicalName = catalogHit?.botanicalName || recipe.botanicalName || ''
  const tags = catalogHit?.tags || recipe.tags || []

  return {
    id: `custom-${Date.now()}`,
    name: nameZh,
    nameZh,
    nameEn,
    species,
    botanicalName,
    tags,
    seed: Number.isFinite(recipe.seed) ? recipe.seed : Math.floor(Math.random() * 10000),
    blurb: `来自工作台的自定义树「${species}」。将按你保存的形态参数，走过四季与衰老。`,
    badge: '自定义',
    tint: '#efe8dc',
    lifeSpan,
    adultHeight: clampDisplayHeight(recipe.height || 12),
    evergreen,
    christmas: /christmas|圣诞|spruce|fir|pine|云杉|冷杉|松/i.test(`${label} ${species}`),
    riparian: isRiparianSpecies(species, tags, botanicalName),
    alpine: isAlpineSpecies(species, tags, botanicalName),
    recipe: base,
    custom: true,
  }
}

function mixHex(a, b, t) {
  const ca = parseInt(String(a).replace('#', ''), 16)
  const cb = parseInt(String(b).replace('#', ''), 16)
  const ar = (ca >> 16) & 255
  const ag = (ca >> 8) & 255
  const ab = ca & 255
  const br = (cb >> 16) & 255
  const bg = (cb >> 8) & 255
  const bb = cb & 255
  const r = Math.round(ar + (br - ar) * t)
  const g = Math.round(ag + (bg - ag) * t)
  const bl = Math.round(ab + (bb - ab) * t)
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`
}

function smooth01(t) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

/**
 * How closely an imported recipe should match its Studio adult look.
 * 萌芽/幼苗 stay sapling-like; 青年→壮年 ramp to the saved form.
 */
export function importedFormMaturity(lifeProgress) {
  const t = Math.max(0, Math.min(1, lifeProgress))
  // 0–12%: barely resembles the import (twig / seedling).
  if (t < 0.12) return 0.08 + (t / 0.12) * 0.1
  // 12–45%: climb through 幼苗 into 青年 — reach full likeness by mid youth.
  if (t < 0.45) return 0.18 + smooth01((t - 0.12) / 0.33) * 0.82
  return 1
}

/**
 * Pull an imported adult recipe back toward a juvenile TreeGen form.
 * Built-in starter seeds already develop via growth.age alone.
 */
function applyImportedYouthForm(base, seedProfile, lifeProgress, ageInt) {
  if (!seedProfile?.custom) return ageInt
  const form = importedFormMaturity(lifeProgress)
  const adultAge = ageInt
  const saplingAge = Math.max(1, Math.min(8, Math.round(adultAge * 0.06 + 1)))
  const youthAge = Math.max(1, Math.round(saplingAge + (adultAge - saplingAge) * form))

  const adultH = base.height ?? seedProfile.adultHeight ?? 12
  base.height = adultH * (0.16 + 0.84 * form)

  // Crown / foliage richness of the saved recipe arrives with maturity.
  if (base.density != null) base.density = (base.density ?? 1) * (0.28 + 0.72 * form)
  if (base.leafScale != null) base.leafScale = (base.leafScale ?? 1) * (0.45 + 0.55 * form)
  if (base.flowerScale != null) base.flowerScale = (base.flowerScale ?? 1) * form
  if (base.fruitScale != null) base.fruitScale = (base.fruitScale ?? 1) * form * form
  if (base.droop != null) base.droop = (base.droop ?? 0) * (0.25 + 0.75 * form)

  // Adult bark character (deep furrows / lichen) only once the trunk is older.
  if (base.weathering != null) base.weathering *= 0.2 + 0.8 * form
  if (base.scars != null) base.scars *= 0.15 + 0.85 * form
  if (base.lichen != null) base.lichen *= 0.1 + 0.9 * form
  if (base.ridges != null) base.ridges = (base.ridges ?? 0.7) * (0.35 + 0.65 * form)

  return youthAge
}

export function buildGrowthRecipe(seedProfile, age, seasonVisual, lifeProgress = 0) {
  const base = seedProfile.recipe
    ? { ...seedProfile.recipe }
    : {
        species: seedProfile.species,
        seed: seedProfile.seed,
        detail: 'balanced',
        resolution: 128,
      }

  if (base.detail !== 'balanced' && base.detail !== 'closeup') {
    base.detail = 'balanced'
  }
  // 128 keeps crowns readable and cuts createTree cost a lot vs 256.
  if (!base.resolution || base.resolution > 128) base.resolution = 128

  const sen = Math.max(0, (lifeProgress - 0.62) / 0.38)
  const dying = Math.max(0, (lifeProgress - 0.82) / 0.18)

  // `age` should already be TreeGen-scaled; clamp again as a hard safety rail.
  let ageInt = Math.max(1, Math.min(TREEGEN_MAX_AGE, Math.round(age)))
  ageInt = applyImportedYouthForm(base, seedProfile, lifeProgress, ageInt)
  // Hard ceiling so redwoods / palms never outgrow the camera framing budget.
  const displayH = clampDisplayHeight(seedProfile.adultHeight ?? base.height ?? 12)
  if (base.height == null || base.height > displayH) base.height = displayH
  else base.height = Math.min(base.height, DISPLAY_HEIGHT_MAX)
  base.growth = {
    age: ageInt,
    soil: seedProfile.site?.soil ?? (sen > 0.55 ? 'rocky' : 'loam'),
    water: Math.round(24 - sen * 10),
    sunlight: Math.round(78 - sen * 18),
    fertility: Math.round(80 - sen * 35),
    wind: Math.round(18 + sen * 28),
    terrain: seedProfile.site?.terrain ?? 'level',
    ...(base.growth || {}),
    age: ageInt,
  }

  const seasonIndex = seasonVisual?.seasonIndex ?? 0
  const weatherId = seasonVisual?.weather?.id
  const canopy = Math.max(0, Math.min(1, seasonVisual?.canopy ?? 1))
  // End of life: skeleton only — no hanging dead leaves on any species.
  const bareEnd = lifeProgress >= 0.88 || dying > 0.55 || canopy <= 0.02

  // Habits: avoid binary winter/spring cuts — density carries the seasonal story.
  delete base.habit
  if (bareEnd || (!seedProfile.evergreen && canopy < 0.05)) {
    base.habit = bareEnd && lifeProgress >= 0.88 ? 'dead' : 'winter'
  } else if (seedProfile.evergreen && seasonIndex === 3 && canopy < 0.95) {
    base.habit = 'snow'
  } else if (weatherId === 'storm' && lifeProgress > 0.35 && canopy > 0.35) {
    base.habit = 'storm'
  } else if (
    (weatherId === 'mist' || weatherId === 'shower') &&
    seasonIndex === 0 &&
    lifeProgress > 0.55
  ) {
    // Only older trunks pick up spring moss — young bark stayed oddly green.
    base.habit = 'moss'
  }

  // Gradual crown: spring flush / autumn thin driven by canopy, not a hard habit flip.
  const baseDensity = base.density ?? 1
  if (bareEnd || base.habit === 'winter' || base.habit === 'dead') {
    base.density = 0
    delete base.autumn
  } else if (!seedProfile.evergreen) {
    base.density = Math.max(0.04, baseDensity * canopy)
  } else {
    base.density = Math.max(0.55, baseDensity * canopy)
  }

  // Seasonal tint — skipped once the tree is a bare corpse.
  let autumn = seasonVisual?.autumn ?? 0
  if (!bareEnd && base.habit !== 'winter' && base.habit !== 'dead') {
    if (sen > 0) {
      autumn = Math.max(autumn, 0.35 + sen * 0.65)
    }
    if (seasonIndex === 2) {
      autumn = Math.max(autumn, 0.4 + (seasonVisual?.seasonLocal ?? 0) * 0.5)
    }
    if (!seedProfile.evergreen) {
      base.autumn = autumn * Math.min(1, canopy / 0.25)
      base.autumnColour = seasonVisual?.autumnColour || '#c43e16'
    } else if (seedProfile.evergreen && sen > 0 && base.habit !== 'snow') {
      const green = base.leaf || '#6f8f5a'
      const tip = base.tips || '#8aa86a'
      base.leaf = mixHex(green, '#7a5a32', 0.35 + sen * 0.55)
      base.tips = mixHex(tip, '#5a4030', 0.4 + sen * 0.5)
      delete base.autumn
    } else if ('autumn' in base && base.habit !== 'snow') {
      base.autumn = seasonIndex === 2 ? autumn : 0
    }
  }

  // Aging bark: deep furrows, scars, lichen — keep lichen modest so wood stays brown.
  const ageBark = Math.max(sen, lifeProgress * 0.35)
  base.weathering = Math.min(1.45, (base.weathering ?? 0.38) + ageBark * 0.95)
  base.scars = Math.min(1.25, (base.scars ?? 0.3) + ageBark * 0.75)
  base.lichen = Math.min(
    0.55,
    (base.lichen ?? 0.12) + ageBark * 0.28 + (base.habit === 'moss' ? 0.12 : 0),
  )
  base.ridges = Math.min(1.6, (base.ridges ?? 0.7) + ageBark * 0.65)
  base.roughness = Math.min(1, (base.roughness ?? 0.75) + ageBark * 0.2)

  if (sen > 0 && !bareEnd && base.habit !== 'winter') {
    base.density = Math.max(0.05, (base.density ?? 1) * (1 - sen * 0.55))
    base.droop = Math.min(1, (base.droop ?? 0.2) + sen * 0.45)
  }

  if (bareEnd || base.habit === 'dead') {
    base.droop = Math.min(1, (base.droop ?? 0.2) + 0.55)
    base.weathering = Math.min(1.5, (base.weathering ?? 0.5) + 0.45)
    base.scars = Math.min(1.3, (base.scars ?? 0.4) + 0.35)
  }

  return base
}

/** Cheap height estimate (no mesh) for smooth size tweening between rebuilds. */
export function estimateHeight(seedProfile, age, lifeProgress = 0) {
  try {
    const recipe = buildGrowthRecipe(seedProfile, age, { autumn: 0 }, lifeProgress)
    const report = simulateGrowth(recipe)
    if (report?.height) return report.height
  } catch {
    // fall through
  }
  const adult = seedProfile.adultHeight || 12
  const t = Math.max(0, Math.min(1, lifeProgress))
  return Math.max(0.4, adult * (1 - Math.exp(-3.2 * t)))
}
