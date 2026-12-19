import { ThreeJSTreeGen, createRock, createTree } from 'threejs-tree-gen'
import TreeBuildWorker from './treeBuild.worker.js?worker&inline'
import { unpackGeometry, unpackMaps } from './meshPack.js'

let worker = null
let workerFailed = false
let nextId = 1
const pending = new Map()
/** @type {Array<{ id: number, recipe: object, rock: boolean, resolve: Function, reject: Function }>} */
const high = []
const low = []
let inflight = 0

function hydrate(recipe, packed) {
  return new ThreeJSTreeGen(recipe, {
    geometry: {
      wood: unpackGeometry(packed.wood),
      foliage: unpackGeometry(packed.foliage),
      leaves: packed.leaves,
    },
    bark: unpackMaps(packed.bark, 'bark'),
    leaf: unpackMaps(packed.leaf, 'leaf'),
  })
}

function fallbackBuild(recipe, rock) {
  return rock ? createRock(recipe) : createTree(recipe)
}

function ensureWorker() {
  if (workerFailed) return null
  if (worker) return worker
  try {
    worker = new TreeBuildWorker()
    worker.onmessage = (event) => {
      const { id, ok, packed, error } = event.data || {}
      const job = pending.get(id)
      pending.delete(id)
      inflight = Math.max(0, inflight - 1)
      if (job) {
        if (ok) {
          try {
            job.resolve(hydrate(job.recipe, packed))
          } catch (err) {
            job.reject(err)
          }
        } else {
          job.reject(new Error(error || 'tree worker failed'))
        }
      }
      pump()
    }
    worker.onerror = (event) => {
      console.warn('tree worker error', event?.message || event)
      workerFailed = true
      const leftover = [...pending.values()]
      pending.clear()
      inflight = 0
      for (const job of leftover) {
        try {
          job.resolve(fallbackBuild(job.recipe, job.rock))
        } catch (err) {
          job.reject(err)
        }
      }
      const queued = [...high, ...low]
      high.length = 0
      low.length = 0
      for (const job of queued) {
        try {
          job.resolve(fallbackBuild(job.recipe, job.rock))
        } catch (err) {
          job.reject(err)
        }
      }
      try {
        worker?.terminate()
      } catch {
        /* ignore */
      }
      worker = null
    }
    return worker
  } catch (err) {
    console.warn('tree worker unavailable', err)
    workerFailed = true
    return null
  }
}

function pump() {
  const w = ensureWorker()
  if (!w || inflight > 0) return
  const job = high.shift() || low.shift()
  if (!job) return
  inflight += 1
  pending.set(job.id, job)
  w.postMessage({ id: job.id, recipe: job.recipe })
}

function enqueue(recipe, { rock = false, priority = 'high' } = {}) {
  if (!ensureWorker()) {
    return Promise.resolve(fallbackBuild(recipe, rock))
  }
  return new Promise((resolve, reject) => {
    const job = { id: nextId++, recipe, rock, resolve, reject }
    if (priority === 'low') low.push(job)
    else high.push(job)
    pump()
  })
}

/** Build a plant off the main thread when the worker is available. */
export function buildTree(recipe, opts = {}) {
  return enqueue(recipe, { ...opts, rock: false })
}

/** Same worker path as TreeGen createRock. */
export function buildRock(input = {}, opts = {}) {
  const recipe = { species: 'Granite Boulder', ...input }
  return enqueue(recipe, { ...opts, rock: true, priority: opts.priority || 'low' })
}

/** Drop queued low-priority jobs (e.g. companions after returning to picker). */
export function cancelLowPriorityBuilds() {
  while (low.length) {
    const job = low.shift()
    job.reject(new Error('cancelled'))
  }
}
