import './style.css'
import { buildTree } from './life/treeFactory.js'
import {
  STARTER_SEEDS,
  seedFromRecipe,
  randomCatalogSeed,
  seedFromCatalogEntry,
  listCatalogTrees,
  catalogCardLabels,
  resolveTreeNames,
  buildGrowthRecipe,
  continuousGrowthAge,
  calendarYearsAtWall,
  wallFromYearFraction,
  estimateHeight,
  clampDisplayHeight,
  DISPLAY_HEIGHT_MAX,
  seedIsRiparian,
  seedIsAlpine,
} from './life/seeds.js'
import {
  LIFE_DURATION,
  lifeStage,
  seasonVisuals,
  yearFractionAtLife,
} from './life/seasons.js'
import { createAmbience } from './audio/ambience.js'
import { createStudioEffects } from './effects/studioEffects.js'
import { CATALOG_THUMBS } from './life/catalogThumbs.js'

const heightCache = new Map()
function cachedEstimateHeight(seedProfile, age, lifeProgress) {
  const key = `${seedProfile.id || seedProfile.species}|${age}|${lifeProgress >= 0.88 ? 1 : 0}`
  if (heightCache.has(key)) return heightCache.get(key)
  const h = estimateHeight(seedProfile, age, lifeProgress)
  heightCache.set(key, h)
  return h
}
import { createWorld } from './scene/world.js'
import { detectGraphics, describeGraphics } from './scene/graphics.js'
import {
  createChristmasLights,
  setChristmasLightsVisible,
  updateChristmasLights,
  disposeChristmasLights,
} from './scene/christmasLights.js'

const canvas = document.getElementById('stage')
const picker = document.getElementById('picker')
const seedGrid = document.getElementById('seed-grid')
const hud = document.getElementById('hud')
const toast = document.getElementById('toast')
const yearLabel = document.getElementById('year-label')
const seasonLabel = document.getElementById('season-label')
const dayLabel = document.getElementById('day-label')
const weatherLabel = document.getElementById('weather-label')
const stageLabel = document.getElementById('stage-label')
const lifeProgressEl = document.getElementById('life-progress')
const lifeThumb = document.getElementById('life-thumb')
const lifeScrub = document.getElementById('life-scrub')
const btnPlay = document.getElementById('btn-play')
const btnMute = document.getElementById('btn-mute')
const btnHelp = document.getElementById('btn-help')
/** User mute preference — survives pause / rehome until toggled again. */
let userMuted = false
const helpModal = document.getElementById('help-modal')
const btnPick = document.getElementById('btn-pick')
const catalogModal = document.getElementById('catalog-modal')
const catalogGrid = document.getElementById('catalog-grid')
const catalogMeta = document.getElementById('catalog-meta')
const catalogTotal = document.getElementById('catalog-total')
const catalogPrev = document.getElementById('catalog-prev')
const catalogNext = document.getElementById('catalog-next')
const catalogPageList = document.getElementById('catalog-page-list')
const catalogGoto = document.getElementById('catalog-goto')
const rehomeBtn = document.getElementById('rehome')
const treeNameZh = document.getElementById('tree-name-zh')
const treeNameEn = document.getElementById('tree-name-en')
const ambience = createAmbience()
const studioFx = createStudioEffects()

const CATALOG_PAGE_SIZE = 10
const catalogEntries = listCatalogTrees()
let catalogPage = 0
function ensureCatalogThumbs() {
  return CATALOG_THUMBS || {}
}

function openHelp() {
  helpModal?.classList.remove('hidden')
  btnHelp?.setAttribute('aria-expanded', 'true')
}

function closeHelp() {
  helpModal?.classList.add('hidden')
  btnHelp?.setAttribute('aria-expanded', 'false')
}

function catalogPageCount() {
  return Math.max(1, Math.ceil(catalogEntries.length / CATALOG_PAGE_SIZE))
}

/** Ant Design–style page window: first/last + neighbours, with ellipsis gaps. */
function catalogPagerItems(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i)
  const pages = new Set([0, total - 1, current])
  for (let d = 1; d <= 1; d++) {
    if (current - d >= 0) pages.add(current - d)
    if (current + d < total) pages.add(current + d)
  }
  if (current <= 3) {
    for (let i = 0; i < 5; i++) pages.add(i)
  }
  if (current >= total - 4) {
    for (let i = total - 5; i < total; i++) if (i >= 0) pages.add(i)
  }
  const sorted = [...pages].sort((a, b) => a - b)
  const out = []
  let prev = -2
  for (const p of sorted) {
    if (prev >= 0 && p - prev > 1) out.push('ellipsis')
    out.push(p)
    prev = p
  }
  return out
}

function goCatalogPage(pageIndex) {
  const totalPages = catalogPageCount()
  const next = Math.max(0, Math.min(totalPages - 1, pageIndex | 0))
  if (next === catalogPage) {
    if (catalogGoto) catalogGoto.value = String(catalogPage + 1)
    return
  }
  catalogPage = next
  renderCatalogPage()
}

function renderCatalogPager(totalPages) {
  if (catalogTotal) {
    catalogTotal.textContent = `共 ${catalogEntries.length} 种`
  }
  if (catalogPrev) catalogPrev.disabled = catalogPage <= 0
  if (catalogNext) catalogNext.disabled = catalogPage >= totalPages - 1
  if (catalogGoto) {
    catalogGoto.max = String(totalPages)
    catalogGoto.value = String(catalogPage + 1)
  }
  if (!catalogPageList) return

  catalogPageList.replaceChildren(
    ...catalogPagerItems(catalogPage, totalPages).map((item) => {
      if (item === 'ellipsis') {
        const dots = document.createElement('span')
        dots.className = 'catalog-page-ellipsis'
        dots.textContent = '•••'
        dots.setAttribute('aria-hidden', 'true')
        return dots
      }
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `catalog-page-num${item === catalogPage ? ' is-active' : ''}`
      btn.textContent = String(item + 1)
      btn.setAttribute('aria-label', `第 ${item + 1} 页`)
      if (item === catalogPage) btn.setAttribute('aria-current', 'page')
      btn.addEventListener('click', () => goCatalogPage(item))
      return btn
    }),
  )
}

function renderCatalogPage() {
  if (!catalogGrid) return
  const totalPages = catalogPageCount()
  catalogPage = Math.max(0, Math.min(catalogPage, totalPages - 1))
  const start = catalogPage * CATALOG_PAGE_SIZE
  const slice = catalogEntries.slice(start, start + CATALOG_PAGE_SIZE)
  const thumbs = ensureCatalogThumbs()

  if (catalogMeta) {
    catalogMeta.textContent = ''
    catalogMeta.classList.add('hidden')
  }
  renderCatalogPager(totalPages)

  const cells = slice.map((entry) => {
    const zh = entry.nameZh || resolveTreeNames({ species: entry.name, nameEn: entry.name }).zh
    const en = entry.name
    const labels = catalogCardLabels(entry)
    const thumb = thumbs[entry.id] || thumbs[String(entry.id)] || ''
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'catalog-card'
    btn.title = `${zh} · ${en}`
    btn.innerHTML = `
      ${
        thumb
          ? `<img class="catalog-thumb" src="${thumb}" alt="" width="120" height="120" loading="lazy" decoding="async" />`
          : `<span class="catalog-thumb catalog-thumb-empty" aria-hidden="true"></span>`
      }
      <span class="catalog-zh">${zh}</span>
      <span class="catalog-en">${en}</span>
      ${
        labels.length
          ? `<span class="catalog-tags">${labels
              .map((label) => `<span class="catalog-tag">${label}</span>`)
              .join('')}</span>`
          : ''
      }
    `
    btn.addEventListener('click', async () => {
      try {
        closeCatalog()
        await adoptSeed(seedFromCatalogEntry(entry))
      } catch (err) {
        console.error(err)
        showToast(`领养失败：${err.message || err}`)
      }
    })
    return btn
  })
  // Pad to a full 2×5 page so the last page keeps the same grid height.
  while (cells.length < CATALOG_PAGE_SIZE) {
    const spacer = document.createElement('div')
    spacer.className = 'catalog-slot-empty'
    spacer.setAttribute('aria-hidden', 'true')
    cells.push(spacer)
  }
  catalogGrid.replaceChildren(...cells)
}

function openCatalog() {
  if (!catalogModal || !catalogEntries.length) {
    showToast('图鉴为空')
    return
  }
  closeHelp()
  catalogModal.classList.remove('hidden')
  btnPick?.setAttribute('aria-expanded', 'true')
  renderCatalogPage()
}

function closeCatalog() {
  catalogModal?.classList.add('hidden')
  btnPick?.setAttribute('aria-expanded', 'false')
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.()
    } else {
      await document.exitFullscreen?.()
    }
  } catch {
    /* browser may block without gesture; F11 still works natively */
  }
}

function syncTreeNameTag(seed) {
  const { zh, en } = resolveTreeNames(seed)
  if (treeNameZh) treeNameZh.textContent = zh
  if (treeNameEn) treeNameEn.textContent = en
}

function syncAmbience(visual) {
  if (!visual) return
  const w = visual.weather || {}
  ambience.setMix({
    seasonIndex: visual.seasonIndex ?? 1,
    seasonCard: visual.seasonCard ?? 0,
    firstAutumn: !!visual.firstAutumn,
    secondAutumn: !!visual.secondAutumn,
    // Hard winter gate: only the winter life-card (sequence index 2).
    winter: (visual.seasonIndex ?? -1) === 3 && (visual.seasonCard ?? -1) === 2,
    dayLabel: visual.dayLabel || '',
    night: visual.night ?? 0,
    rain: Math.max(w.rain ?? 0, (w.storm ?? 0) * 0.85),
    snow: w.snow ?? 0,
    wind: visual.wind ?? 0.35,
    storm: w.storm ?? 0,
    insects: w.insects ?? 0,
    mist: w.mist ?? 0,
  })
}
const recipeFile = document.getElementById('recipe-file')
const btnRandom = document.getElementById('btn-random')

function setPlayMode(mode) {
  // mode: 'pause' | 'play' | 'replay'
  btnPlay.dataset.mode = mode
  const label = mode === 'pause' ? '暂停' : mode === 'play' ? '继续' : '再看一遍'
  btnPlay.setAttribute('aria-label', label)
  btnPlay.title = label
}

function syncMuteBtn() {
  if (!btnMute) return
  btnMute.dataset.muted = userMuted ? 'true' : 'false'
  const label = userMuted ? '取消静音' : '静音'
  btnMute.setAttribute('aria-label', label)
  btnMute.title = label
}

const gpuFallback = document.getElementById('gpu-fallback')
const gpuFallbackMsg = document.getElementById('gpu-fallback-msg')
const gpuRetry = document.getElementById('gpu-retry')
const graphicsInfo = detectGraphics()

function showGpuFallback(message) {
  picker?.classList.add('hidden')
  hud?.classList.add('hidden')
  helpModal?.classList.add('hidden')
  catalogModal?.classList.add('hidden')
  if (gpuFallbackMsg) gpuFallbackMsg.textContent = message || describeGraphics({ tier: 'none' })
  gpuFallback?.classList.remove('hidden')
}

function hideGpuFallback() {
  gpuFallback?.classList.add('hidden')
}

let world = null
if (graphicsInfo.tier === 'none') {
  console.warn('TreeLife graphics unavailable', graphicsInfo)
  showGpuFallback(describeGraphics(graphicsInfo))
} else {
  try {
    world = createWorld(canvas, graphicsInfo)
    const note = describeGraphics(graphicsInfo)
    if (note && graphicsInfo.tier !== 'high') {
      // Soft notice once — app still runs with degraded FX.
      setTimeout(() => showToast(note, 4200), 600)
    }
  } catch (err) {
    console.error(err)
    showGpuFallback(
      err?.name === 'GraphicsUnavailableError' || /WebGL/i.test(String(err?.message || ''))
        ? describeGraphics({ tier: 'none' })
        : `场景初始化失败：${err.message || err}`,
    )
  }
}

gpuRetry?.addEventListener('click', () => {
  window.location.reload()
})

const state = {
  seed: null,
  tree: null,
  lights: null,
  playing: true,
  speed: 1, // fixed life pace; UI speed control removed
  age: 1,
  wallLife: 0, // 0→1 wall-clock life; years ease from this for long-lived species
  displayedAge: 0,
  meshHeight: 1,
  elapsed: 0,
  rebuilding: false,
  ended: false,
  clock: 0,
  lastVisualKey: '',
  framed: false,
  lastSeasonMesh: -1,
  lastCanopyStep: -1,
  bareMesh: false,
  currentScale: null,
  targetScale: null,
  scrubbing: false,
  scrubWasPlaying: false,
  swapPending: null,
}

/** Keep fill gradient mapped to the full track (not stretched to fill width). */
function syncLifeBarGradient() {
  if (!lifeScrub || !lifeProgressEl) return
  const w = lifeScrub.clientWidth
  if (w > 0) lifeScrub.style.setProperty('--life-track-w', `${w}px`)
}

/** Drive fill + thumb together; used by HUD and scrubbing preview. */
function setLifeBar(fraction) {
  const t = Math.max(0, Math.min(1, fraction ?? 0))
  const pct = t * 100
  const css = `${pct.toFixed(2)}%`
  syncLifeBarGradient()
  if (lifeProgressEl) lifeProgressEl.style.width = css
  if (lifeThumb) lifeThumb.style.left = css
  if (lifeScrub) lifeScrub.setAttribute('aria-valuenow', String(Math.round(pct)))
}

function showToast(message, ms = 2800) {
  toast.textContent = message
  toast.classList.remove('hidden')
  clearTimeout(showToast._t)
  showToast._t = setTimeout(() => toast.classList.add('hidden'), ms)
}

function renderPicker(seeds = STARTER_SEEDS) {
  if (!seedGrid) return
  const thumbs = ensureCatalogThumbs()
  seedGrid.replaceChildren(
    ...seeds.map((seed) => {
      const zh = seed.nameZh || seed.name
      const en = seed.nameEn || seed.species || ''
      const labels = (Array.isArray(seed.labels) ? seed.labels : [seed.badge])
        .filter(Boolean)
        .slice(0, 2)
      const thumb =
        thumbs[seed.catalogId] ||
        thumbs[String(seed.catalogId)] ||
        ''
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `seed-card${seed.christmas ? ' christmas' : ''}`
      btn.style.setProperty('--card-tint', seed.tint)
      btn.innerHTML = `
        <div class="seed-card-top">
          ${
            thumb
              ? `<img class="seed-card-thumb" src="${thumb}" alt="" width="96" height="96" loading="lazy" decoding="async" />`
              : `<span class="seed-card-thumb seed-card-thumb-empty" aria-hidden="true"></span>`
          }
          <div class="seed-card-meta">
            <span class="seed-card-zh">${zh}</span>
            <span class="seed-card-en">${en}</span>
            ${
              labels.length
                ? `<span class="seed-card-tags">${labels
                    .map((label) => `<span class="seed-card-tag">${label}</span>`)
                    .join('')}</span>`
                : ''
            }
          </div>
        </div>
        <div class="seed-card-bottom">
          <p class="seed-card-blurb">${seed.blurb}</p>
        </div>
      `
      btn.addEventListener('click', () => adoptSeed(seed))
      return btn
    }),
  )
}

/** Hang lights only after the tree has some bulk (skip oversized sapling decor). */
const CHRISTMAS_LIGHTS_AFTER = 0.34

function removeChristmasLights() {
  if (!state.lights) return
  state.lights.parent?.remove(state.lights)
  disposeChristmasLights(state.lights)
  state.lights = null
  world.setBloom?.(0)
}

function clearPlant() {
  removeChristmasLights()
  studioFx.detach()
  if (state.swapPending?.next) {
    state.swapPending.next.dispose?.()
    state.swapPending = null
  }
  if (state.tree) {
    world.plantRoot.remove(state.tree)
    state.tree.dispose?.()
    state.tree = null
  }
}

function commitTree(next, { ageInt, progress, visual }) {
  const allowShadow = !!world.graphics?.settings?.shadows
  next.traverse((obj) => {
    if (obj.isMesh) {
      // Leaf alpha shadows are expensive; bark alone keeps a readable contact.
      const bark = allowShadow && obj.name === 'bark'
      obj.castShadow = bark
      obj.receiveShadow = bark
    }
  })

  const keepHeight =
    state.currentScale != null && state.meshHeight > 0
      ? state.currentScale * state.meshHeight
      : null

  clearPlant()
  state.tree = next
  world.plantRoot.add(next)
  state.displayedAge = ageInt
  state.meshHeight = Math.max(
    0.35,
    next.parameters?.height || cachedEstimateHeight(state.seed, ageInt, progress),
  )

  // Keep the on-screen height across rebuilds; only topology swaps.
  if (keepHeight != null) {
    state.currentScale = keepHeight / state.meshHeight
    state.tree.scale.setScalar(state.currentScale)
    applyTreeScale(false)
  } else {
    applyTreeScale(true)
  }
  // First shot: frame for mid-life stature so the viewport just fits a 壮年 tree.
  // Seedling starts small; later growth fills the same framing (camera stays put).
  if (!state.framed) {
    world.updateTerrain(progress, visual.seasonIndex, state.age)
    const midlifeH = continuousTargetHeight(state.seed, 0.55)
    world.frameOpening(midlifeH)
    state.framed = true
  }
  world.setLeafSource(next)
  studioFx.attach(next, state.seed)
  studioFx.sync(visual)
  syncChristmasLights(visual, progress)
  state.lastSeasonMesh = visual.seasonIndex
  state.lastCanopyStep = visual.canopyStep ?? -1
  state.bareMesh = progress >= 0.88 || (visual.canopy ?? 1) <= 0.02
}

function flushPendingSwap() {
  const pending = state.swapPending
  if (!pending || !state.seed || world.isViewBusy?.()) return
  state.swapPending = null
  const progress = lifeProgressNow()
  const ageInt = meshAgeFor(state.age, state.seed.lifeSpan)
  const { visual } = currentVisual()
  const canopyStep = visual.canopyStep ?? 0
  if (pending.ageInt !== ageInt || pending.canopyStep !== canopyStep) {
    pending.next.dispose?.()
    rebuildTree(true)
    return
  }
  commitTree(pending.next, { ageInt, progress, visual })
}

function syncChristmasLights(visual, progress) {
  if (!state.seed?.christmas || !state.tree) {
    removeChristmasLights()
    world.setBloom?.(0)
    return
  }
  const dying = progress > 0.82
  const ready = progress >= CHRISTMAS_LIGHTS_AFTER && !dying
  if (!ready) {
    removeChristmasLights()
    world.setBloom?.(0)
    return
  }
  const LIGHTS_VERSION = 5
  if (!state.lights || state.lights.userData.version !== LIGHTS_VERSION) {
    if (state.lights) {
      state.lights.parent?.remove(state.lights)
      disposeChristmasLights(state.lights)
      state.lights = null
    }
    // Measure in local (unscaled) space so bulbs match the mesh, then parent
    // under the tree so size follows growth scale automatically.
    const scale = state.tree.scale.x
    state.tree.scale.setScalar(1)
    state.lights = createChristmasLights(state.tree)
    state.lights.userData.version = LIGHTS_VERSION
    state.tree.scale.setScalar(scale)
    state.tree.add(state.lights)
  }
  const night = visual.night ?? 0
  const nightLit = visual.seasonIndex === 3 && night > 0.25
  setChristmasLightsVisible(state.lights, true, nightLit)
  // Studio glare handles the halo — UnrealBloom only washed snow/needles white.
  world.setBloom?.(0)
}

/**
 * Year-step between TreeGen rebuilds. Fine while young so a single spring→summer
 * never swaps a twig for a mid-age crown; coarser later to limit hitch cost.
 */
function meshAgeStep(ageYears) {
  if (ageYears < 14) return 2
  if (ageYears < 32) return 3
  if (ageYears < 60) return 5
  if (ageYears < 100) return 8
  return 12
}

/** Discrete TreeGen age snapped to the local year step. */
function meshAgeFor(age, lifeSpan) {
  const t = Math.min(1, Math.max(0, age / lifeSpan))
  const continuous = continuousGrowthAge(t, lifeSpan)
  const step = meshAgeStep(continuous)
  return Math.max(1, Math.round(continuous / step) * step)
}

function lifeProgressNow() {
  if (!state.seed) return 0
  return Math.min(1, state.age / state.seed.lifeSpan)
}

/**
 * Remap life progress for stature only: shoot up while young, then nearly
 * plateau through middle / old age (branching still follows calendar age).
 */
function statureProgress(lifeProgress) {
  const t = Math.max(0, Math.min(1, lifeProgress))
  // Ease-out: ~half height by ~22% life, ~85% by mid-life, little after.
  return 1 - Math.pow(1 - t, 2.35)
}

/** Smooth display height from interpolated TreeGen estimates (not step mesh ages). */
function continuousTargetHeight(seed, lifeProgress) {
  const adult = clampDisplayHeight(seed.adultHeight || 12)
  const age = continuousGrowthAge(statureProgress(lifeProgress), seed.lifeSpan)
  // Cap age for height so the veteran push does not keep stretching the trunk.
  const matureAge = continuousGrowthAge(0.7, seed.lifeSpan)
  const heightAge = Math.min(age, matureAge * 1.06)
  const a0 = Math.max(1, Math.floor(heightAge))
  const a1 = a0 + 1
  const f = Math.max(0, Math.min(1, heightAge - a0))
  const h0 = cachedEstimateHeight(seed, a0, lifeProgress)
  const h1 = cachedEstimateHeight(seed, a1, Math.min(1, a1 / Math.max(1, seed.lifeSpan)))
  const fromGen = h0 + (h1 - h0) * f
  // Soft ceiling near catalogue adult height so late life stays calm — never past camera budget.
  return Math.max(0.35, Math.min(adult * 1.05, fromGen, DISPLAY_HEIGHT_MAX))
}

/**
 * Scale the live mesh so visual height tracks the continuous age curve.
 * Rebuilds only change topology — height keeps rising without stop–go pulses.
 */
function applyTreeScale(immediate = false) {
  if (!state.tree || !state.seed || !state.meshHeight) return
  const progress = lifeProgressNow()
  const hTarget = continuousTargetHeight(state.seed, progress)
  const scale = Math.max(0.2, hTarget / state.meshHeight)
  state.targetScale = scale
  if (immediate || state.currentScale == null) {
    state.currentScale = scale
    state.tree.scale.setScalar(state.currentScale)
  }
}

function tickTreeScale(dt) {
  if (!state.tree || state.targetScale == null || state.currentScale == null) return
  // Soft chase — height should feel like steady growth, not a punch each step.
  const k = 1 - Math.exp(-dt * 1.6)
  state.currentScale += (state.targetScale - state.currentScale) * k
  if (Math.abs(state.targetScale - state.currentScale) < 0.0004) {
    state.currentScale = state.targetScale
  }
  state.tree.scale.setScalar(state.currentScale)
}

function currentVisual() {
  if (!state.seed) return null
  const lifeProgress = Math.min(1, state.age / state.seed.lifeSpan)
  // Age finishes in LIFE_DURATION; seasons follow SEASON_SEQUENCE (18s each).
  const yearFraction = yearFractionAtLife(lifeProgress)
  const visual = seasonVisuals(
    yearFraction,
    lifeProgress,
    state.seed.seed ?? 1,
    !!state.seed.evergreen,
    seedIsRiparian(state.seed),
  )

  // Studio: evergreens keep needles; bare end has nothing left to shed.
  if (state.seed.evergreen || lifeProgress >= 0.88) {
    visual.leafFall = 0
  }

  if (state.seed.christmas && visual.seasonIndex === 3) {
    // Keep Studio Dark lighting; only deepen the winter sky for festive night.
    const night = visual.night ?? 0
    if (night > 0.35) {
      visual.fogNear = Math.max(visual.fogNear, 28)
      visual.skyTurbidity = Math.min(visual.skyTurbidity, 2.2)
    } else {
      visual.skyTurbidity = Math.max(visual.skyTurbidity, 5)
    }
  }
  return { visual, lifeProgress, yearFraction }
}

async function rebuildTree(force = false) {
  if (!state.seed || state.rebuilding) return
  const progress = lifeProgressNow()
  const ageInt = meshAgeFor(state.age, state.seed.lifeSpan)
  if (!force && ageInt === state.displayedAge) return

  state.rebuilding = true
  const { visual } = currentVisual()
  const recipe = buildGrowthRecipe(state.seed, ageInt, visual, progress)

  try {
    // Grow + maps run in a worker so the render loop keeps ticking.
    const next = await buildTree(recipe)
    if (!state.seed) {
      next.dispose?.()
      return
    }
    // Uploading a new crown during orbit costs ~30ms — hold it until the drag ends.
    if (state.tree && !force && world.isViewBusy?.()) {
      if (state.swapPending?.next) state.swapPending.next.dispose?.()
      state.swapPending = {
        next,
        ageInt,
        canopyStep: visual.canopyStep ?? -1,
      }
      return
    }
    commitTree(next, { ageInt, progress, visual })
  } catch (err) {
    console.error(err)
    showToast(`生成失败：${err.message || err}`)
  } finally {
    state.rebuilding = false
  }
}

async function adoptSeed(seed) {
  state.seed = seed
  state.wallLife = 0
  state.age = calendarYearsAtWall(0, seed.lifeSpan)
  state.displayedAge = 0
  state.meshHeight = 1
  state.elapsed = 0
  state.ended = false
  state.playing = true
  state.framed = false
  state.lastVisualKey = ''
  state.lastSeasonMesh = -1
  state.lastCanopyStep = -1
  state.bareMesh = false
  state.currentScale = null
  state.targetScale = null
  heightCache.clear()
  setPlayMode('pause')
  picker.classList.add('hidden')
  hud.classList.remove('hidden')
  syncTreeNameTag(seed)
  ambience.unlock()
  ambience.setMuted(userMuted)
  ambience.setPaused(false)
  syncMuteBtn()

  const boot = seasonVisuals(
    yearFractionAtLife(0),
    0,
    seed.seed ?? 1,
    !!seed.evergreen,
    seedIsRiparian(seed),
  )
  const alpine = seedIsAlpine(seed)
  seed.alpine = alpine
  // Highland trees get ridged mountain ground; others keep the gentle yard.
  world.setTerrainStyle?.(alpine ? 'alpine' : 'meadow')
  // New life → new random hillside (still gentle under the trunk).
  world.reshuffleTerrain(((seed.seed ?? 1) * 7919 + ((Math.random() * 1e6) | 0)) | 0)
  const riparian = seedIsRiparian(seed)
  seed.riparian = riparian
  world.setRiparianLake(riparian, seed.seed ?? 1, boot.seasonIndex ?? 0)
  // Bake hillside + lake bowl before the first frame — no easing from the old yard.
  world.settleTerrain?.(0, boot.seasonIndex ?? 0, state.age)
  world.companions.start(seed.seed ?? 1, boot.seasonIndex ?? 0, { riparian })
  await rebuildTree(true)
  updateHud(true)
}

function updateHud(force = false) {
  if (!state.seed) return
  const { visual, lifeProgress } = currentVisual()

  yearLabel.textContent = `第 ${Math.max(1, Math.floor(state.age))} 年`
  seasonLabel.textContent = visual.seasonName
  if (dayLabel) dayLabel.textContent = visual.dayLabel || '白昼'
  weatherLabel.textContent = visual.weather.label
  stageLabel.textContent = state.ended ? '生命已尽' : lifeStage(lifeProgress)
  // While dragging the thumb, keep the preview position — don't fight the clock.
  if (!state.scrubbing) setLifeBar(lifeProgress)

  world.applySeason(visual, force)
  world.updateTerrain(lifeProgress, visual.seasonIndex, state.age)
  studioFx.sync(visual)
  syncAmbience(visual)

  applyTreeScale(false)
  syncChristmasLights(visual, lifeProgress)

  const key = `${visual.seasonIndex}-${visual.dayLabel}-${visual.weather.id}-${lifeProgress > 0.82 ? 'd' : 'a'}`
  if (force || key !== state.lastVisualKey) {
    state.lastVisualKey = key
  }
}

function openPicker() {
  clearPlant()
  world.companions.stop()
  world.setRiparianLake?.(false)
  world.setTerrainStyle?.('meadow')
  ambience.setPaused(true)
  ambience.setMuted(true)
  state.seed = null
  state.ended = false
  state.framed = false
  hud.classList.add('hidden')
  picker.classList.remove('hidden')
  renderPicker()
}

btnMute?.addEventListener('click', () => {
  ambience.unlock()
  userMuted = !userMuted
  ambience.setMuted(userMuted)
  syncMuteBtn()
})

btnPlay.addEventListener('click', () => {
  ambience.unlock()
  if (state.ended) {
    state.wallLife = 0
    state.age = calendarYearsAtWall(0, state.seed.lifeSpan)
    state.displayedAge = 0
    state.ended = false
    state.playing = true
    state.framed = false
    state.bareMesh = false
    state.lastCanopyStep = -1
    state.currentScale = null
    state.targetScale = null
    heightCache.clear()
    setPlayMode('pause')
    ambience.setMuted(userMuted)
    ambience.setPaused(false)
    syncMuteBtn()
    const alpine = seedIsAlpine(state.seed)
    state.seed.alpine = alpine
    world.setTerrainStyle?.(alpine ? 'alpine' : 'meadow')
    world.reshuffleTerrain((((state.seed?.seed ?? 1) * 4999) ^ ((Math.random() * 1e6) | 0)) | 0)
    const riparian = seedIsRiparian(state.seed)
    state.seed.riparian = riparian
    world.setRiparianLake(riparian, state.seed.seed ?? 1, 0)
    world.settleTerrain?.(0, 0, state.age)
    world.companions.start(state.seed?.seed ?? 1, 0, { riparian })
    rebuildTree(true)
    return
  }
  state.playing = !state.playing
  setPlayMode(state.playing ? 'pause' : 'play')
  // Pause = hard audio stop; play = resume same graph (no re-alloc / leak).
  ambience.setPaused(!state.playing)
})

rehomeBtn.addEventListener('click', openPicker)

btnHelp?.addEventListener('click', () => {
  if (helpModal?.classList.contains('hidden')) openHelp()
  else closeHelp()
})

helpModal?.addEventListener('click', (event) => {
  if (event.target?.closest?.('[data-help-close]')) closeHelp()
})

btnPick?.addEventListener('click', () => {
  if (catalogModal?.classList.contains('hidden')) openCatalog()
  else closeCatalog()
})

catalogModal?.addEventListener('click', (event) => {
  if (event.target?.closest?.('[data-catalog-close]')) closeCatalog()
})

catalogPrev?.addEventListener('click', () => {
  goCatalogPage(catalogPage - 1)
})

catalogNext?.addEventListener('click', () => {
  goCatalogPage(catalogPage + 1)
})

function commitCatalogGoto() {
  if (!catalogGoto) return
  const raw = Number.parseInt(String(catalogGoto.value).trim(), 10)
  if (!Number.isFinite(raw)) {
    catalogGoto.value = String(catalogPage + 1)
    return
  }
  goCatalogPage(raw - 1)
}

catalogGoto?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault()
    commitCatalogGoto()
  }
})

catalogGoto?.addEventListener('change', () => {
  commitCatalogGoto()
})

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && catalogModal && !catalogModal.classList.contains('hidden')) {
    event.preventDefault()
    closeCatalog()
    return
  }
  if (event.key === 'Escape' && helpModal && !helpModal.classList.contains('hidden')) {
    event.preventDefault()
    closeHelp()
    return
  }
  if (event.key === 'F11') {
    // Prefer Page Fullscreen API so the canvas fills the display cleanly.
    event.preventDefault()
    toggleFullscreen()
  }
})

/** Jump wall-clock + calendar age to a life-bar fraction (0→1). */
async function seekLifeProgress(fraction, { pause = true } = {}) {
  if (!state.seed) return
  const p = Math.max(0, Math.min(1, fraction))
  state.wallLife = wallFromYearFraction(p, state.seed.lifeSpan)
  state.age = calendarYearsAtWall(state.wallLife, state.seed.lifeSpan)
  state.ended = p >= 0.999
  if (pause) {
    state.playing = false
    setPlayMode(state.ended ? 'replay' : 'play')
    ambience.setPaused(true)
  } else if (state.ended) {
    state.playing = false
    setPlayMode('replay')
    ambience.setPaused(true)
  }
  state.bareMesh = false
  state.lastCanopyStep = -1
  state.currentScale = null
  state.targetScale = null
  removeChristmasLights()
  const { visual, lifeProgress } = currentVisual()
  const riparian = seedIsRiparian(state.seed)
  state.seed.riparian = riparian
  if (riparian) {
    world.lake?.applySeasonLook?.(visual.seasonIndex ?? 0)
  }
  world.companions.start(state.seed.seed ?? 1, visual.seasonIndex, { riparian })
  // Slider seeks should snap the hillside — no long morph lag.
  world.settleTerrain?.(lifeProgress, visual.seasonIndex, state.age)
  await rebuildTree(true)
  applyTreeScale(true)
  syncChristmasLights(visual, lifeProgress)
  updateHud(true)
}

function scrubFromEvent(event) {
  if (!lifeScrub || !state.seed) return
  const rect = lifeScrub.getBoundingClientRect()
  if (rect.width <= 0) return
  const x = ('clientX' in event ? event.clientX : event.touches?.[0]?.clientX) ?? 0
  const t = Math.max(0, Math.min(1, (x - rect.left) / rect.width))
  setLifeBar(t)
  return t
}

if (lifeScrub) {
  let pending = null

  const begin = (event) => {
    if (!state.seed || event.button === 2 || state.scrubbing) return
    state.scrubbing = true
    state.scrubWasPlaying = state.playing && !state.ended
    // Freeze the life clock for the whole drag so the bar cannot jitter.
    if (state.scrubWasPlaying) {
      state.playing = false
      ambience.setPaused(true)
    }
    lifeScrub.classList.add('is-scrubbing')
    pending = scrubFromEvent(event)
    lifeScrub.setPointerCapture?.(event.pointerId)
    event.preventDefault()
  }
  const move = (event) => {
    if (!state.scrubbing) return
    pending = scrubFromEvent(event)
  }
  const end = async (event) => {
    if (!state.scrubbing) return
    const t = pending ?? scrubFromEvent(event)
    pending = null
    lifeScrub.classList.remove('is-scrubbing')
    state.scrubbing = false
    if (t == null) {
      if (state.scrubWasPlaying) {
        state.playing = true
        setPlayMode('pause')
        ambience.setPaused(false)
      }
      state.scrubWasPlaying = false
      return
    }
    // Seek always lands paused — avoids resume fighting the new position.
    await seekLifeProgress(t, { pause: true })
    state.scrubWasPlaying = false
  }

  lifeScrub.addEventListener('pointerdown', begin)
  lifeScrub.addEventListener('pointermove', move)
  lifeScrub.addEventListener('pointerup', end)
  lifeScrub.addEventListener('pointercancel', end)
  lifeScrub.addEventListener('keydown', async (event) => {
    if (!state.seed || state.scrubbing) return
    const step = event.shiftKey ? 0.1 : 0.02
    let p = lifeProgressNow()
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') p += step
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') p -= step
    else if (event.key === 'Home') p = 0
    else if (event.key === 'End') p = 1
    else return
    event.preventDefault()
    await seekLifeProgress(p)
  })
}

async function importRecipeFile(file) {
  if (!file) return
  try {
    const text = await file.text()
    const seed = seedFromRecipe(text, file.name)
    showToast(`已导入「${seed.name}」，正在种下…`)
    await adoptSeed(seed)
  } catch (err) {
    showToast(err.message || '导入失败')
  }
}

btnRandom?.addEventListener('click', async () => {
  try {
    await adoptSeed(randomCatalogSeed())
  } catch (err) {
    console.error(err)
    showToast(`随机失败：${err.message || err}`)
  }
})

recipeFile.addEventListener('change', async () => {
  const file = recipeFile.files?.[0]
  recipeFile.value = ''
  await importRecipeFile(file)
})

;['dragenter', 'dragover'].forEach((type) => {
  window.addEventListener(type, (event) => {
    event.preventDefault()
  })
})

window.addEventListener('drop', async (event) => {
  event.preventDefault()
  const file = [...(event.dataTransfer?.files || [])].find(
    (f) => /\.json$/i.test(f.name) || f.type.includes('json'),
  )
  if (file) await importRecipeFile(file)
})

let hudAcc = 0
let windFrame = 0

function tick(now) {
  if (!world) return
  if (world.isContextLost?.()) {
    requestAnimationFrame(tick)
    return
  }
  const rawDt = (now - state.clock) / 1000 || 0
  state.clock = now
  // Smooth FX use a clamped step; life time catches up after mesh rebuild stalls.
  const dt = Math.min(0.05, rawDt)
  const lifeDt = Math.min(2.5, rawDt)
  state.elapsed += dt

  world.controls.update()
  world.tickSeason(dt)
  const snap = state.seed ? currentVisual() : null
  const windNow = snap?.visual.wind ?? 0.3
  world.tickEffects(dt, windNow, state.elapsed, snap
    ? {
        dt: state.playing && !state.ended ? lifeDt : 0,
        speed: state.speed,
        lifeProgress: snap.lifeProgress,
        seasonIndex: snap.visual.seasonIndex,
        ageYears: state.age,
      }
    : null)

  if (state.seed && state.playing && !state.ended && !state.scrubbing) {
    // Wall clock is linear; calendar years ease in for long lives (slow youth, fast finale).
    state.wallLife = Math.min(
      1,
      state.wallLife + (lifeDt * state.speed) / LIFE_DURATION,
    )
    state.age = calendarYearsAtWall(state.wallLife, state.seed.lifeSpan)

    if (state.wallLife >= 1) {
      state.wallLife = 1
      state.age = state.seed.lifeSpan
      state.ended = true
      state.playing = false
      setPlayMode('replay')
      ambience.setPaused(true)
      if (!state.rebuilding) rebuildTree(true)
    } else if (!state.rebuilding && !state.swapPending) {
      const { visual, lifeProgress } = snap
      const nextMeshAge = meshAgeFor(state.age, state.seed.lifeSpan)
      const canopyStep = visual.canopyStep ?? 0
      const shouldBare = lifeProgress >= 0.88 || (visual.canopy ?? 1) <= 0.02
      // Rebuild on age / canopy steps — not every season flip (that caused hitches + leaf pops).
      if (
        nextMeshAge !== state.displayedAge ||
        canopyStep !== state.lastCanopyStep ||
        (shouldBare && !state.bareMesh)
      ) {
        rebuildTree(
          nextMeshAge === state.displayedAge ||
            canopyStep !== state.lastCanopyStep ||
            (shouldBare && !state.bareMesh),
        )
      }
    }
  } else if (state.seed) {
    applyTreeScale(false)
  }

  // HUD / season retarget ~8–10 Hz — every-frame DOM + applySeason was a major hitch.
  // Skip while scrubbing so the thumb preview is not overwritten by the clock.
  hudAcc += dt
  if (state.seed && !state.scrubbing && hudAcc >= 0.1) {
    hudAcc = 0
    updateHud()
  }

  tickTreeScale(dt)
  world.tickTerrain?.(dt)
  flushPendingSwap()
  world.tickShadows?.()

  // Wind every other frame is enough; keep it running while orbiting.
  windFrame++
  if (state.tree?.updateWind && windFrame % 2 === 0) {
    state.tree.updateWind(state.elapsed, snap?.visual.wind ?? 0.4)
  }
  if (state.lights?.visible) updateChristmasLights(state.lights, state.elapsed)
  if (state.seed && state.playing && !state.ended) ambience.tick(dt)
  studioFx.tick(dt)

  if (world.render) world.render()
  else world.renderer.render(world.scene, world.camera)
  requestAnimationFrame(tick)
}

// First gesture unlocks audio (browser autoplay policy).
window.addEventListener(
  'pointerdown',
  () => {
    if (state.seed) ambience.unlock()
  },
  { once: false, passive: true },
)

window.addEventListener('resize', syncLifeBarGradient)

if (world) {
  renderPicker()
  window.__treeLife = { getState: () => state, world, graphics: graphicsInfo }
  requestAnimationFrame(tick)
} else {
  window.__treeLife = { getState: () => state, world: null, graphics: graphicsInfo }
}
